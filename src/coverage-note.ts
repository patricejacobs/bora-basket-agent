/**
 * WHAT THE BASE KNOWS ABOUT A PLACE SOMEBODY ASKED ABOUT.
 *
 * "Do you all deliver to Linden?" was answered with the list of services and
 * nothing about Linden. The base was holding the answer the whole time:
 * Linden is in the books at $15,500 for a car, and it is TAXI ONLY - no
 * shopping, no restaurant run, no parcel goes there. That is a real answer,
 * and the customer got a brochure instead.
 *
 * The base resolves, the model only words it. So the facts go into the note
 * as facts, and the agent has nothing left to invent.
 */
import { findZone } from './zones.ts';
import { money } from './config.ts';
import { resolveEnds } from './taxi-ends.ts';

/**
 * A line per place named in `text` that the base can price, or null.
 *
 * Only places that SETTLE. A span that resolves to nothing is not reported as
 * "we do not go there" - the base cannot tell the difference between a place
 * it has never heard of and a spelling it did not catch, and telling a
 * customer in Mabaruma that we do not serve them would be a guess with a
 * fare in it. That case is the agent's own rule: ask which area it is near.
 */
export function placesTheyAskedAbout(text: string): string | null {
  const said = String(text ?? '');
  if (!said.trim()) return null;

  const ends = resolveEnds(said);
  const seen = new Set<string>();
  const lines: string[] = [];

  for (const side of ['from', 'to'] as const) {
    const end = ends[side];
    if (!end || end.kind !== 'settled' || !end.place) continue;
    const key = end.place.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const found = findZone(end.place);
    if (found.kind !== 'found') continue;
    const z = found.match;

    lines.push(
      z.taxiOnly
        ? `${z.place} IS in the books, but for a car only: ${money(z.fee)} to or from town. ` +
          'No grocery shopping, restaurant run or parcel goes out that far - say so plainly ' +
          'rather than taking an order we cannot deliver.'
        : `${z.place} IS covered - all four services - and the delivery or fare is ` +
          `${money(z.fee)}.`,
    );
  }

  return lines.length > 0 ? lines.join(' ') : null;
}
