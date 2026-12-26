/**
 * The shop does not swear at anybody, and this is the part that is not a
 * request.
 *
 * The instructions tell the agent plainly: never swear, never insult anybody,
 * in none of the four languages, whatever was said to it first. That is the
 * right instruction and it is still only an instruction - the same standing
 * the fare rule had before `money-guard.ts`, and the same standing the order
 * gate deliberately does not have. A shop that curses at one customer has
 * told everybody in that customer's contacts what it thinks of them, and no
 * apology afterwards reaches the people the screenshot reached.
 *
 * SO IT IS CHECKED ON THE WAY OUT. The sentence carrying it does not go, and
 * the attempt is written down, so a rule nobody can see working becomes one
 * that can be read off a report.
 *
 * WHAT IS NOT IN THE LIST. Mild words that a reasonable customer associate
 * might say in an apology - "damn", "hell", "rubbish" - are left out, because
 * a guard that eats an apology costs more than it saves. The list is for
 * words that are an insult or an obscenity whatever the sentence around them
 * is doing, and every name in the shop's books is swept through it so a
 * village or a dish can never trip it.
 */

/**
 * CHINESE TAKES NO WORD BOUNDARY - see `services.ts`, where the same trap
 * cost a working feature. A single character like the one in "operate" is
 * deliberately absent: it is ordinary in ordinary words, and a guard that
 * fires on a dish name is worse than no guard.
 */
const CHINESE = /傻逼|傻屄|混蛋|王八蛋|白痴|滚蛋|去死|贱人|婊子/;

/**
 * Word-bounded, so "arse" inside a longer ordinary word cannot fire it. The
 * endings are written out rather than left to a wildcard for the same
 * reason: `fuck\w*` would also take a name nobody meant it to.
 */
const WORDS = new RegExp(
  '\\b(?:' +
    // English
    'fuck(?:ing|ed|er|ers|s)?|motherfuck(?:er|ers|ing)|shit(?:ty|head|s)?|bullshit' +
    '|bitch(?:es|ing)?|bastard(?:s)?|a(?:ss|rse)hole(?:s)?|dickhead(?:s)?|prick(?:s)?' +
    '|cunt(?:s)?|wanker(?:s)?|slut(?:s)?|whore(?:s)?|retard(?:s|ed)?' +
    '|idiot(?:s|ic)?|moron(?:s|ic)?|imbecile(?:s)?|scumbag(?:s)?' +
    // Spanish
    '|mierda|puta(?:s)?|puto(?:s)?|pendejo(?:s|a|as)?|cabr[óo]n(?:es)?|joder|co[ñn]o' +
    '|gilipollas|idiota(?:s)?|imb[ée]cil(?:es)?' +
    // Portuguese
    '|merda|caralho|foda(?:-se)?|fodas?|cuzão|cuzao|otário|otario|babaca' +
    '|vagabunda(?:s)?|imbecil(?:is)?' +
    ')\\b',
  'iu',
);

/** True when a piece of text carries a word the shop will not send. */
export function carriesFoulLanguage(text: string): boolean {
  const said = String(text ?? '');
  if (!said) return false;
  return WORDS.test(said) || CHINESE.test(said);
}

/**
 * A reply with any sentence carrying such a word taken out.
 *
 * Sentence by sentence, like the figures guard, because a reply is usually
 * right apart from the one clause - and an answer that reaches the customer
 * minus its worst sentence serves them better than silence does.
 *
 * Nothing survives sometimes, and then the caller says the courteous thing
 * instead. It must not fall back to the model's own words: those are what
 * were being stopped.
 */
export function withoutFoulLanguage(prose: string): { text: string; stopped: string[] } {
  const said = String(prose ?? '');
  if (!carriesFoulLanguage(said)) return { text: said, stopped: [] };

  const parts = said.split(/(?<=[.!?。！？\n])/u);
  const kept: string[] = [];
  const stopped: string[] = [];
  for (const part of parts) {
    if (carriesFoulLanguage(part)) stopped.push(part.trim());
    else kept.push(part);
  }
  return { text: kept.join('').replace(/[ \t]+\n/gu, '\n').trim(), stopped };
}
