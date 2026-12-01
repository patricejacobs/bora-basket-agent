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
import { findZone } from './zones.ts';
import { priceableEnd } from './taxi.ts';
import { areasForLandmark, landmarkNames, landmarkAsAName } from './landmark-memory.ts';
import { familyFor } from './marker-name.ts';
import { streetKey } from './street-memory.ts';
import {
  areasForStreet,
  everyWardForStreet,
  streetAsFiled,
  streetFromBareName,
} from './db/repo.ts';
import { fareBetween } from './zones.ts';
import { money } from './config.ts';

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
  /** Nothing in any of the three books. */
  | { kind: 'unknown'; said: string };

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
  // A fare question is the same sentence as a booking with two words on the
  // front, and somebody asking the price has named the same two places.
  'how much is it', 'how much is', 'how much does it cost', 'how much', 'what is the fare',
  'whats the fare', 'what does it cost', 'price',
  'can i get', 'can i have', 'could i get', 'i would like', 'i want', 'i need',
  'i need a', 'i want a', 'need a', 'need', 'want', 'get me', 'gimme',
  // The past tense, which is how somebody reports what they already asked
  // for: "I wanted a taxi from Brickdam to Mahaica".
  'i wanted a', 'i wanted', 'wanted a', 'wanted', 'i asked for a', 'i asked for',
  'send me', 'send', 'book me', 'book a taxi', 'book a car', 'book',
  'a taxi', 'a car', 'a cab', 'taxi', 'car', 'cab', 'ride',
  'pick me up', 'pick me', 'collect me', 'come for me', 'come get me',
  'i am', "i'm", 'im', 'am',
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

/** The same strip, on a phrase with no comma left in it. */
function pareClause(text: string): string {
  let said = text.trim().replace(/[?!.]+$/, '').replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, '').trim();
  for (let round = 0; round < 12; round += 1) {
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
 * Splits a message into the place somebody is leaving and the place they are
 * going, where it can.
 *
 * The LAST occurrence of the connective, not the first: "i need to book a
 * taxi to kitty" holds ` to ` twice, and the first one makes the pickup
 * "i need" and the destination "book a taxi to kitty". Taking the last
 * leaves "i need to book a taxi", which pares away to nothing — so the
 * message correctly yields a destination and no pickup.
 */
export function readEnds(text: string): { from: string; to: string } {
  const said = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!said) return { from: '', to: '' };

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
  const direct = throughTheTariff(words);
  if (direct) return { kind: 'settled', said: words, place: direct };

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
    if (streetAsFiled(words)) {
      // Even here the choice may not matter. Hadfield Street stands in seven
      // Georgetown wards and every one of them is $500 — too many to OFFER,
      // and nothing to ask about. `everyWardForStreet` holds nothing back,
      // which is what deciding needs and what offering must not have.
      const same = onlyOneFare(everyWardForStreet(words));
      if (same) return { kind: 'settled', said: words, place: same };
      return { kind: 'everywhere', said: words };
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
  const bare = streetFromBareName(words);
  if (bare) {
    const wards = areasForStreet(bare);
    if (wards.length === 1) return { kind: 'settled', said: words, place: wards[0]!.place };
    if (wards.length > 1) {
      const same = onlyOneFare(wards.map((w) => w.place));
      if (same) return { kind: 'settled', said: words, place: same };
      return { kind: 'which', said: words, places: wards.slice(0, 3).map((w) => w.place) };
    }
    // Held in too many wards to offer — but if they all cost the same there
    // is nothing to ask about.
    const sameWide = onlyOneFare(everyWardForStreet(bare));
    if (sameWide) return { kind: 'settled', said: words, place: sameWide };
    return { kind: 'everywhere', said: words };
  }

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

  return { kind: 'unknown', said: words };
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
export function asksForACar(text: string): boolean {
  return /\b(taxi|cab|car|ride|come for me|come get me|pick me up|collect me|drop me|carry me)\b/i.test(
    String(text ?? ''),
  );
}

/** Both ends of what they wrote, each settled, ambiguous, or unknown. */
export function resolveEnds(text: string, pins: { from?: Pin; to?: Pin } = {}): Ends {
  const { from, to } = readEnds(text);
  return {
    from: resolveEnd(from, pins.from ?? null),
    to: resolveEnd(to, pins.to ?? null),
  };
}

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
  if (end.kind === 'everywhere') {
    return `"${end.said}" — a street the shop KNOWS, but it runs through too many` +
      ' wards for any of them to be the answer';
  }
  return `"${end.said}" — NOT in the tariff, not in the landmark book, and not a street the base knows`;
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
export function endsNote(text: string, pins: { from?: Pin; to?: Pin } = {}): string | null {
  const ends = resolveEnds(text, pins);

  if (!ends.from && !ends.to) {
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

  const settled = (end: End | null): end is End & { kind: 'settled' } =>
    end !== null && end.kind === 'settled';

  if (settled(ends.from) && settled(ends.to)) {
    const quoted = fareBetween(ends.from.place, ends.to.place);
    lines.push(
      quoted
        ? `THE FARE IS ${money(quoted.fee)}, and that figure is the tariff's.` +
            ' Read both places back in your own words, say the fare, and ask whether' +
            ' to send a car. Do not call taxi_fare — it is answered above.'
        : 'Both ends are known but the tariff sets no fare between them. Say so' +
            ' plainly and that the chauffeur will agree it; do not invent a figure.',
    );
  }

  const missing: string[] = [];
  if (!ends.from || ends.from.kind !== 'settled') missing.push('pickup');
  if (!ends.to || ends.to.kind !== 'settled') missing.push('destination');

  if (missing.length > 0) {
    lines.push(
      'WHAT TO ASK FOR, and nothing else: the ' + missing.join(' and the ') + '.',
    );
    // The standing instruction, and the reason this module was written.
    if (settled(ends.from) || settled(ends.to)) {
      lines.push(
        'NAME THE END YOU ALREADY HAVE while you ask for the other one, so they' +
          ' can see it was understood and do not repeat it.',
      );
    }
  }

  const unknown = [ends.from, ends.to].filter(
    (e): e is End & { kind: 'unknown' } => e !== null && e.kind === 'unknown',
  );
  if (unknown.length > 0) {
    lines.push(
      'YOU MAY NOT CONFIRM ' +
        unknown.map((u) => `"${u.said}"`).join(' or ') +
        '. Nothing in the shop knows where that is, so saying it back as though it' +
        ' were understood — or asking them to confirm it — promises a car to a' +
        ' place nobody can send one to, and the question has to be asked again' +
        ' afterwards. SAY YOU DO NOT KNOW IT, by name, and ask which area it is' +
        ' in. The area is what prices the trip; their own words are kept for the' +
        ' chauffeur to look for.',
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

  lines.push(
    'Do not send a list of areas or a menu unless they ask for one; ask in' +
      ' words. Do not greet them if this conversation is already under way.]',
  );

  return lines.join(NL);
}
