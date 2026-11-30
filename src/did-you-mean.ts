/**
 * The nearest names to something the shop could not place.
 *
 * A passenger who writes "Vryheids Lus" gets told the shop has no set fare
 * for it, and that is a full stop: the only way on is to guess again, with
 * no idea what spelling the shop is waiting for. The name was one letter
 * away from a village it prices.
 *
 * This is as close to predictive text as WhatsApp allows. There are no
 * keystrokes to work with — a message arrives finished — so a suggestion can
 * only come after, as a correction. Three of them, as taps.
 *
 * It looks in the two books that live in memory: the tariff, and the
 * landmarks. The street index is not here because it does its own reaching
 * already — `areasForStreet` finds a nearest key by sound — so a typed
 * street that is close is answered rather than missed, and what reaches this
 * is a village or a landmark name.
 *
 * It suggests nothing rather than something weak. A list of three places
 * that are not what somebody meant is worse than a plain question: they have
 * to read all three, reject all three, and are then no further on.
 */
import { allowance, distance, plain, soundalike, tariff } from './zones.ts';
import {
  landmarkAsAName,
  landmarkKey,
  landmarkNames,
  placeOfLandmark,
} from './landmark-memory.ts';

export type Meant = {
  /** The name to offer, spelled the way the book spells it. */
  name: string;
  /** The tariff place it resolves to, which is what prices the trip. */
  place: string;
  /** How far from what they wrote, in letters. Smaller is nearer. */
  off: number;
};

/**
 * How wrong a spelling may be and still be worth offering.
 *
 * `allowance` is the tariff's own rule — a letter per seven of the name's
 * length, per word — and this is deliberately no more generous. A suggestion
 * further out than the matcher itself would accept is not a correction, it is
 * the shop changing the subject.
 */
const nearEnough = (said: string, candidate: string): number | null => {
  const a = plain(said);
  const b = plain(candidate);
  if (!a || !b) return null;

  const off = distance(a, b, 6);
  if (off <= allowance(b)) return off;

  // And the same again by sound, which is how "Vryheids" reaches
  // "Vryheid's" and "Campbleville" reaches "Campbellville": the fold turns
  // c into k and v into f, so a name misheard rather than misspelled still
  // lands. Counted as one letter worse, so an exact spelling always wins.
  const sa = soundalike(a);
  const sb = soundalike(b);
  if (sa && sb && distance(sa, sb, 6) <= allowance(sb)) {
    return distance(sa, sb, 6) + 1;
  }
  return null;
};

/**
 * Up to `limit` names worth offering, nearest first.
 *
 * Empty when nothing is near, which is the common and correct answer: most
 * things the shop cannot place are not misspellings of anything.
 */
export function didYouMean(said: string, limit = 3): Meant[] {
  const typed = String(said ?? '').trim();
  if (plain(typed).length < 4) return [];

  const found: Meant[] = [];

  for (const zone of tariff()) {
    const off = nearEnough(typed, zone.place);
    if (off === null) continue;
    // Exactly right is not a suggestion. If the tariff can place it, this
    // was never called; if it reaches here anyway, offering somebody their
    // own words back is noise.
    if (off === 0 && plain(typed) === plain(zone.place)) continue;
    found.push({ name: zone.place, place: zone.place, off });
  }

  for (const name of landmarkNames()) {
    const where = placeOfLandmark(name);
    // A landmark in two villages cannot be offered as one row: the row would
    // settle an end, and which end it settled would be a guess.
    if (!where) continue;
    const off = nearEnough(typed, name);
    if (off === null) continue;
    if (off === 0 && landmarkKey(typed) === name) continue;
    // Shown as a name, not as the key it is matched by. The book stores
    // "brickdam police station" because that is what a typed name is
    // compared against; offering it back raw looks like something broken
    // rather than like the place they meant.
    found.push({ name: landmarkAsAName(name), place: where, off });
  }

  // Nearest first, and a shorter name before a longer one at the same
  // distance: "Hope" is a likelier reading of "Hpe" than "Hopetown" is.
  found.sort((a, b) => a.off - b.off || a.name.length - b.name.length);

  // One name once, however many books hold it.
  const seen = new Set<string>();
  const out: Meant[] = [];
  for (const m of found) {
    const key = plain(m.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(m);
    if (out.length >= limit) break;
  }
  return out;
}
