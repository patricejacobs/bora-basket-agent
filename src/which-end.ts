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
  // "come for me at the back of the sports club" says where somebody is as
  // plainly as "pick me up" does, and `asksForACar` has always read it that
  // way. It is here because `endsNote` now asks this module whether a message
  // ANNOUNCED a place at all before it reports one, and a pickup phrase that
  // went unrecognised would have taken the shop's one protection against
  // confirming a place it cannot find with it.
  /\bcome (?:for|get) (?:me|us)\b/,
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
const TAKING_IT_BACK = [
  // The seven this started with.
  /\binstead\b/,
  /\brather\b/,
  /\bactually\b/,
  /\bno wait\b/,
  /\bmake it\b/,

  // "change to Kitty" as well as "change it to Kitty" - the object is how a
  // person says it, not whether they mean it.
  /\bchange (?:it |that |my )?to\b/,

  // Saying what they meant.
  /\bi (?:meant|mean)\b/,
  /\bi said\b/,
  /\bcorrection\b/,

  // Apologising for it, which is how most people take something back.
  /\bsorry\b/,
  /\bmy (?:mistake|bad|error)\b/,
  /\boops\b/,
  /\bmistake\b/,

  // Cancelling what they said.
  /\bscratch that\b/,
  /\bforget\b/,
  /\bignore\b/,
  /\bdisregard\b/,
  /\bnot? that\b/,

  // Thinking again.
  /\bsecond thought/,
  /\blet(?:s| us) say\b/,
  /\bwrong\b/,

  // "no, Kitty" and "no no Diamond". THE ONE THAT NEEDED CARE: `flat` turns
  // "No. 78 Eliza and Mary" into "no 78 eliza and mary", and that is a
  // village of this country, not somebody taking something back. So a number
  // after it is never a correction - nor are the polite "no" phrases, which
  // mean agreement rather than refusal.
  /^no\b(?!\s*(?:\d|problem|worries|worry|rush|hurry|need))/,
  // "not Kitty, Campbellville", but not "not far from Kitty" or "not sure".
  /\bnot\b(?!\s*(?:far|sure|yet|really|much))/,

  // Spanish and Portuguese, which the base answers in.
  /\b(?:perdon|perdona|disculpa|desculpa)\b/,
  /\b(?:en realidad|na verdade)\b/,
  /\b(?:quise decir|quis dizer)\b/,
  /\bmejor\b/,
  /\bmelhor\b/,

  // Chinese has no spaces to anchor to.
  /不是/,
  /改成/,
  /其实/,
];

/**
 * Whether this is changing an answer rather than giving a new one.
 *
 * "Instead" is the word that was in front of the base when it got this
 * wrong, and it is the plainest sign that the passenger is correcting
 * something they already said. On its own it settles nothing - it only says
 * that filling the empty blank is the one thing this message is not.
 *
 * WHAT WAS MEASURED. Against 24 ordinary ways of taking something back, the
 * five words this started with read SEVEN:
 *
 *     read   campbellville instead      MISS   no, Kitty
 *     read   actually Diamond           MISS   sorry, 14 Light Street
 *     read   make it Diamond            MISS   I meant Kitty
 *     read   change it to Kitty         MISS   not Kitty, Campbellville
 *     read   rather Kitty               MISS   scratch that, Diamond
 *     read   no wait, Diamond           MISS   my mistake, Diamond
 *     read   better make it Kitty       MISS   change to Kitty
 *                                       MISS   forget Kitty, Diamond
 *                                       ... 17 in all
 *
 * The seventeen misses are not a lost question. This flag is the one thing
 * stopping a corrected place from dropping into whichever blank is empty, so
 * every miss is "make it Diamond" becoming a PICKUP in Diamond, and a car
 * sent to a village the passenger is not standing in.
 *
 * THE COSTS ARE NOT SYMMETRICAL, which is why this list is generous. A miss
 * sends a car to the wrong place. A false reading only means the shop asks
 * which end they meant instead of guessing - slower, and never wrong.
 *
 * BUT NOT SO GENEROUS THAT IT EATS A VILLAGE NAME. `flat` turns "No. 78
 * Eliza and Mary" into "no 78 eliza and mary", and this country has a good
 * many villages called No. something. A plain /\bno\b/ would have read every
 * one of them as a passenger taking something back.
 */
export function changingTheirMind(said: string): boolean {
  const t = flat(said);
  return TAKING_IT_BACK.some((p) => p.test(t));
}
