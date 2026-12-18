/**
 * What to call somebody in a sentence, out of the name a kitchen typed.
 *
 * A first name is how you say it out loud: "type the code from Shawn" reads
 * like a person at a gate, where "from Shawn Jacobs" reads like a form being
 * filled in. So seventeen messages across this shop cut a name to its first
 * word before speaking it, and on an ordinary name that is right.
 *
 * WHAT WAS MEASURED. On a name taken down over a telephone it is not right at
 * all. A cook writing "A. Singh" on a ticket produced "Ask A. for the code",
 * and the same fault reported from the live base - "type the four-digit code
 * from A" - was read as a letter with no person behind it:
 *
 *     Shawn Jacobs   -> Shawn        an ordinary name, said as a person would
 *     A. Singh       -> A.           an initial is not a name
 *     J Ramnarine    -> J            the same, without the full stop
 *     Mrs. Persaud   -> Mrs.         a title is not a name either
 *
 * Of the 7 names for people in the live book, none is cut badly today. That is
 * luck: a cook taking a name down a telephone writes initials and titles, and
 * the base has no say in which it gets.
 *
 * THE RULE IS ONE SENTENCE: cut to the first word only when the first word is
 * a name. An initial or a title means say the whole thing - "the code from
 * A. Singh", "from Mrs. Persaud" - which reads perfectly well at a gate and
 * never leaves an associate asking for a single letter.
 *
 * FOUR TITLES, AND DELIBERATELY NOT MORE. Mr, Mrs, Ms and Dr, chosen by
 * Patrice on 18 December 2026. Miss, Sir and Rev were offered and not taken;
 * so were Aunty and Uncle, which are used as respectful address in Guyana and
 * would have meant a card reading "the code from Aunty Pat" rather than "from
 * Aunty". Adding one is this list and a check, and nothing else - but it is
 * his call, not a guess made here.
 */

/** Mr, Mrs, Ms, Dr - with or without the full stop, in any case. */
const TITLES = new Set(['mr', 'mrs', 'ms', 'dr']);

/** A single letter, with or without a full stop: "A", "A.", "J". */
const INITIAL = /^[A-Za-z]\.?$/;

export function isATitle(word: string): boolean {
  return TITLES.has(word.trim().replace(/\.$/, '').toLowerCase());
}

export function isAnInitial(word: string): boolean {
  return INITIAL.test(word.trim());
}

/**
 * The name to say, or '' when there is no name - so every caller keeps its own
 * words for that case: "the customer", "them", "the passenger".
 */
export function spokenName(name: string | null | undefined): string {
  const whole = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!whole) return '';
  const first = whole.split(' ')[0] ?? '';
  if (!first) return '';
  return isAnInitial(first) || isATitle(first) ? whole : first;
}
