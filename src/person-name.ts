/**
 * A person's name, as a card should print it.
 *
 * Reported from the live base: a job card reading "For *Shawn. Harry*, at
 * ...". Four places write a customer's or a recipient's name and not one
 * of them tidied anything - the name was trimmed, cut to length, and
 * stored exactly as it arrived, punctuation and all.
 *
 * Which of the four let the stop through is not knowable from here, and
 * does not matter: a full stop after a whole word is never right in a
 * name, whichever door it came in through. So it is taken off at every
 * door, from one function, rather than guessed at in one of them.
 *
 * AN INITIAL KEEPS ITS STOP. "J. Persaud" is how a great many people
 * write their own name, and an associate reading "J Persaud" at a gate is
 * reading something the customer did not write. The test is what the stop
 * follows: one letter is an initial, two or more is a word that has no
 * business carrying one.
 */
export function tidyPersonName(said: string): string {
  let name = String(said ?? '').trim();
  if (name === '') return '';

  // A TITLE KEEPS ITS STOP TOO, for the same reason an initial does: it is
  // how the person writes their own name, and "Mrs Persaud" at a gate is
  // not what they sent. A short list, because it has to be certain - any
  // word not on it that carries a stop is the fault being fixed.
  const title = /^(?:mr|mrs|ms|miss|dr|prof|rev|fr|sr|jr|st|hon|capt|sgt)$/iu;

  // The stop after a whole word, wherever it stands. "Shawn. Harry" and
  // "Shawn Harry." are the same fault in two places.
  name = name.replace(/(\p{L}{2,})\.(?=\s|$)/gu, (whole, word: string) =>
    title.test(word) ? whole : word,
  );

  // Commas and semicolons, which arrive when a name is read out of a
  // longer sentence and are never part of one.
  name = name.replace(/[,;]+(?=\s|$)/gu, '');

  // What is left of the edges once those are gone.
  name = name.replace(/^[\s.,;:'"-]+|[\s,;:'"-]+$/gu, '');

  // Spaces that doubled up where something was removed.
  name = name.replace(/\s{2,}/gu, ' ').trim();

  return name;
}
