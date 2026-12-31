/**
 * The words on a button are an answer, not just a label.
 *
 * FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE. The order was built,
 * priced and read back, the gate went up with *Book it* on it - and the
 * customer typed "Book it". The base compared those words against the button's
 * payload, which is `drop:gate:book`, found no match, and put the same card up
 * again. Typed again, same card. A finished order, a customer saying yes in
 * the shop's own words, and no way through.
 *
 * People type what they can see. A button that does not render, a copied
 * message, a reply quoting the words, somebody on a phone that shows the
 * titles but will not send a payload - every one of those arrives as the title
 * and nothing else.
 *
 * EXACT WORDS ONLY, once anything that is not a letter or a digit is taken
 * off. "Check out" is a tap; "I want to check out my beans" is a sentence for
 * the agent, and reading a tap out of the middle of it would be the base
 * answering a question nobody asked.
 */

/** Letters and digits, folded - so "🛒 Check out" and "check out" are one. */
export function bare(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export type Tappable = { id: string; title?: string };

/**
 * The id of the button whose title these words are, or null.
 *
 * Longest title first, so a shop with both "Basket" and "Basket · $960" reads
 * the one the customer actually typed.
 */
export function typedTheButton(text: string, buttons: readonly Tappable[]): string | null {
  const said = bare(text);
  if (said === '') return null;

  const named = buttons
    .filter((b) => (b.title ?? '').trim() !== '')
    .sort((a, b) => (b.title ?? '').length - (a.title ?? '').length);

  for (const b of named) {
    if (bare(b.title ?? '') === said) return b.id;
  }
  return null;
}
