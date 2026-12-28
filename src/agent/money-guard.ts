/**
 * A figure the base never worked out does not reach a customer.
 *
 * WHAT THIS IS FOR. The shop tells the agent, in several places and at
 * length, never to quote a fare itself, never to do the cart arithmetic,
 * never to invent a delivery charge and never to repeat one from an earlier
 * order. The test suite checks that those instructions are PRESENT. Nothing
 * checked that they were obeyed, so the one thing a well-behaved model can
 * still do on an ordinary day is put a plausible number in a sentence:
 *
 *   "That's Diamond to Georgetown — about $2,200, I'll get that booked."
 *
 * The tariff says what it says. The first person to discover the difference
 * is the delivery associate arguing it at somebody's gate with the food
 * already in the bag, and the customer is not wrong to be angry: they were
 * told a price by the shop.
 *
 * SO THE RULE IS NOT A REQUEST ANY MORE. Every figure the base produced in a
 * turn is collected - from what the tools answered, from the messages the
 * base queued, from the shop's own published charges, and from what the
 * customer themselves wrote. A figure in the agent's own prose that is not
 * among them is one nobody can stand behind, and the sentence carrying it
 * does not go out. This is the same move already made for the order gate,
 * the duty check and the payment method: refused in the code, not asked for
 * in the prompt.
 *
 * ONLY FIGURES WRITTEN AS MONEY. A bare number is a size, a count, an order
 * number, a house lot or a telephone - "400 g tin", "2 pieces", "ORD-00007" -
 * and hunting those would break more than it saved. The shop writes every
 * price with its currency mark and the agent is told to do the same, so that
 * is what is read. A model that invents a price writes it like a price.
 */

import { config } from '../config.ts';

/** Every money figure written in a piece of text, in minor units. */
export function figuresIn(text: string): number[] {
  const said = String(text ?? '');
  if (!said) return [];

  // The symbol may be a plain "$" or something longer like "G$", and it is a
  // customer-visible setting, so it is escaped rather than trusted.
  const symbol = config.currency.symbol.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const pattern = new RegExp(`${symbol}\\s*([0-9][0-9,.\\s]*)`, 'gu');

  const found: number[] = [];
  for (const hit of said.matchAll(pattern)) {
    const value = readFigure(hit[1] ?? '');
    if (value !== null) found.push(value);
  }
  return found;
}

/**
 * "2,200" and "2200" and "2,200.00" are one figure; "2,200 and" is where the
 * number stops.
 *
 * Read into minor units so the comparison is exact. A fare of $2,200 and a
 * sentence saying $2,200.00 are the same promise, and neither is $2,200.50.
 */
function readFigure(raw: string): number | null {
  // Stop at the first thing that is not part of a number. A trailing comma
  // or full stop belongs to the sentence, not to the figure.
  const cleaned = raw.replace(/[\s]/gu, '').replace(/[,.]+$/u, '');

  // A FULL STOP BEFORE THREE DIGITS GROUPS THOUSANDS; IT IS NOT A DECIMAL
  // POINT.
  //
  // Measured from a Portuguese conversation: the agent wrote the price the
  // way Portuguese writes it - "$1.850" - and this read $1, could not stand
  // behind $1, and deleted the sentence carrying it. What reached the
  // customer was a shopping list with "850" where four prices should have
  // been, their names and letters gone with them. Spanish and Portuguese
  // both group with a stop, so EVERY price over a thousand was broken for
  // every customer who did not write English.
  //
  // The shop's money has no minor units, so nothing of value is given up by
  // reading a grouped stop as grouping. Three digits and no more, so a real
  // decimal - $1.5 - is still a decimal and still refused.
  const grouped = cleaned.replace(/[,.](?=[0-9]{3}(?:[^0-9]|$))/gu, '');
  if (!/^[0-9][0-9,]*(?:\.[0-9]+)?$/u.test(grouped)) return null;

  const plain = grouped.replace(/,/gu, '');
  const value = Number(plain);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * config.currency.minorPerUnit);
}

/**
 * The sentences of a reply that quote a figure nobody worked out.
 *
 * Sentence by sentence rather than the whole message, because a reply is
 * usually right apart from the number: "Your order is on its way, should be
 * about twenty minutes. That comes to $4,500." The first sentence is worth
 * sending and the second is not.
 */
export function unverifiedFigures(prose: string, allowed: Iterable<number>): number[] {
  const known = new Set(allowed);
  return figuresIn(prose).filter((f) => !known.has(f));
}

/** A reply with any sentence quoting an unverified figure taken out. */
export function withoutUnverifiedFigures(
  prose: string,
  allowed: Iterable<number>,
): { text: string; blocked: number[] } {
  const said = String(prose ?? '');
  const blocked = unverifiedFigures(said, allowed);
  if (blocked.length === 0) return { text: said, blocked: [] };

  const known = new Set(allowed);
  // A sentence ends at a full stop, a question mark, an exclamation, a
  // newline, or their Chinese equivalents - and the mark stays with the
  // sentence it ends, so what is kept still reads as sentences.
  //
  // AND NEVER INSIDE A FIGURE. "$1.850" carries a full stop, so splitting on
  // every full stop cut the price in half: "(b) Karibee Parboiled Rice - $1."
  // went out as one sentence and "850 (saco 5 kg)" as the next, which is how
  // a customer came to be sent a bare "850". A stop with a digit after it is
  // inside a number, not at the end of a sentence.
  const parts = said.split(/(?<=[.!?。！？\n])(?![0-9])/u);
  const kept = parts.filter((part) => figuresIn(part).every((f) => known.has(f)));

  return { text: kept.join('').replace(/[ \t]+\n/gu, '\n').trim(), blocked };
}
