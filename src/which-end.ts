/**
 * Which end of the trip a typed answer is talking about.
 *
 * The booking collects two places, and free text typed into it used to fill
 * whichever one was still empty. That is right for a bare name — somebody
 * asked where they are and answering "Meadow Bank" means their pickup — and
 * wrong the moment the sentence says otherwise.
 *
 * Reported from the live base, with a screenshot. A passenger wrote
 *
 *   i want to go to campellville instead
 *
 * and the base answered "Campbellville — got it, send your exact location
 * and the chauffeur will come straight to you", then asked where they were
 * going. They had said where they were going. The pickup was the empty blank
 * and the blank won, so a change of destination became a pickup in a village
 * the passenger was not standing in — and a car would have gone there.
 *
 * Only the plain ways of saying it, and only when they are unmistakable. A
 * sentence this cannot read returns null and the blank decides as before,
 * which is what nearly every answer is: a place and nothing else.
 */

/** Said without punctuation or doubled spaces, which is how it is matched. */
function flat(said: string): string {
  return said
    .toLowerCase()
    // An apostrophe closes a word rather than breaking it: "i'm at Meadow
    // Bank" has to come out as "im at", not "i m at", or the one phrase
    // somebody is most likely to type goes unread.
    .replace(/['\u2019`]/g, '')
    .replace(/[.,!?;:*_"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Going somewhere.
 *
 * "to" on its own is no use — "I want to go", "talk to me" — so it counts
 * only at the front of the message, where "to Campbellville" is an answer
 * to "where are you going?" and nothing else.
 */
const GOING = [
  /\bgo(?:ing|in)? to\b/,
  /\bhead(?:ing|ed)? (?:to|for)\b/,
  /\b(?:take|carry|drop|bring) (?:me|us)\b/,
  /\bdrop(?:ping)? off\b/,
  /\bdestination\b/,
  /^to /,
  // Spanish and Portuguese, which the base answers in.
  /\b(?:ir|voy|vamos) a\b/,
  /\b(?:ir|vou|vamos) para\b/,
  /\bll[eé]va(?:me|nos)\b/,
  /\bme leva\b/,
  // Chinese has no spaces to anchor to.
  /去/,
];

/**
 * Standing somewhere.
 *
 * "from" counts anywhere, because there is no innocent "from" in an answer
 * about a taxi, and "pick me up" is how it is usually said.
 */
const STANDING = [
  /\bpick(?:ing)? (?:me|us)\b/,
  /\bcollect (?:me|us)\b/,
  /\bi(?:m| am) (?:at|in|by|near|on)\b/,
  /\bwe(?:re| are) (?:at|in|by|near|on)\b/,
  /\bwaiting (?:at|in|by|near|on)\b/,
  /\bfrom\b/,
  /\brecog(?:er|erme|anos)\b/,
  /\bestoy en\b/,
  /\bestou em\b/,
  /\bme busca\b/,
  /我在/,
];

/**
 * The end the words name, or null when they name neither.
 *
 * Both at once is not an answer to one question — "from Kitty to Diamond" is
 * the whole journey — so it names neither and goes to the agent, which can
 * take two places in one sentence where this cannot.
 */
export function endMeant(said: string): 'from' | 'to' | null {
  const t = flat(said);

  // "From Kitty to Diamond" is the whole journey rather than an answer to
  // one question, and naming one of its two ends would be worse than naming
  // neither. The agent takes two places in a sentence; this does not.
  if (/\bfrom\b/.test(t) && /\bto\b/.test(t)) return null;

  const going = GOING.some((p) => p.test(t));
  const standing = STANDING.some((p) => p.test(t));
  if (going === standing) return null;
  return going ? 'to' : 'from';
}

/**
 * Whether this is changing an answer rather than giving a new one.
 *
 * "Instead" is the word that was in front of the base when it got this
 * wrong, and it is the plainest sign that the passenger is correcting
 * something they already said. On its own it settles nothing — it only says
 * that filling the empty blank is the one thing this message is not.
 */
export function changingTheirMind(said: string): boolean {
  return /\b(instead|rather|actually|no wait|change (?:it|that|my)|make it)\b/.test(flat(said));
}

/**
 * Which end a PIN belongs to.
 *
 * Reported from the live base, twice in one message: "the agent still asks me
 * my destination after I submit a map pin", and "it sometimes mixes up my pick
 * up and destination". They are one fault.
 *
 * The slot was chosen by `held === null ? 'pickup' : 'destination'` — whether
 * a PICKUP PIN was already on file, and nothing else. So a passenger who
 * named their pickup in words, was asked "where are you going?", and dropped
 * a pin on where they were going had it filed as the pickup: the pickup had a
 * name but no pin, so the destination pin went into the empty pin slot. Both
 * complaints follow from that one line. The destination was still blank, so
 * the base asked for it again — and the chauffeur's card now pointed at the
 * drop-off as the place to collect from.
 *
 * WHAT THE SHOP ASKED FOR DECIDES IT. The spot question is asked for one end
 * at a time and the base knows which: "send the exact spot you are going to"
 * is a question with one answer, and a pin arriving after it is that answer.
 * That is `asked`, a one-shot spent by the next pin.
 *
 * Only where nothing was asked does the evidence decide, and the evidence is
 * what is SETTLED rather than which pin slot is empty:
 *
 *   A pin landing where the named pickup already is REFINES the pickup. Somebody
 *   who said Diamond and then pinned their gate in Diamond has given the gate,
 *   not a destination.
 *
 *   A pin landing somewhere else, while the destination is the end still
 *   unknown, is the destination. It is the only end it can be an answer to.
 *
 *   Otherwise the first pin is where they are standing and the second is where
 *   they are going, which is the order a journey is described in and how this
 *   behaved before.
 *
 * Pure, and takes the facts rather than reading them, so the rule can be
 * proved without a database and the words of it live in one place.
 */
export type PinEnds = {
  /** The end whose exact spot the shop asked for, or '' if it asked for neither. */
  asked: 'from' | 'to' | '';
  /** A pin already on file for each end. */
  fromPinned: boolean;
  toPinned: boolean;
  /** An end settled by NAME, whether or not it also has a pin. */
  fromNamed: boolean;
  toNamed: boolean;
  /**
   * Whether this pin lands where the NAMED pickup is — within the shop's own
   * pin tolerance — or null when there is nothing to measure it against: no
   * named pickup, or a name the base holds no coordinate for. Null is not
   * "no": it means the question could not be asked, and a guess dressed up as
   * an answer is the fault this whole module exists to stop.
   */
  atTheNamedPickup: boolean | null;
};

export function endForPin(ends: PinEnds): 'pickup' | 'destination' {
  if (ends.asked === 'from') return 'pickup';
  if (ends.asked === 'to') return 'destination';

  // The pickup is named, unpinned, and this pin is not there — and the
  // destination is the end nobody has given at all.
  if (
    ends.fromNamed &&
    !ends.fromPinned &&
    !ends.toNamed &&
    !ends.toPinned &&
    ends.atTheNamedPickup === false
  ) {
    return 'destination';
  }

  return ends.fromPinned ? 'destination' : 'pickup';
}
