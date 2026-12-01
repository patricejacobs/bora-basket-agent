/**
 * The base learning its customers' streets.
 *
 * The tariff is 185 village names. "Lot 20 Garnet Street" is not one of
 * them, so a trip from it could not be priced and went out as "the fare is
 * agreed with the chauffeur" — but "Lot 20 Garnet Street, **Kitty**" is
 * Kitty, and Kitty to Parika is $5,000. The fare was lost for want of one
 * word, and asking for that word every time is a question a regular
 * customer has already answered.
 *
 * Nobody is going to type a street index for Guyana, and no tariff will
 * ever carry one. But the base finishes deliveries all day, and every
 * finished one is a street and a village that were right: somebody drove
 * there and handed over a bag. So it remembers the pairs it has already
 * proved, and after a few weeks it knows the streets its own customers
 * live on.
 *
 * It starts knowing nothing and gets quietly better, which is how a new
 * dispatcher learns a city.
 */
import { findZone, plain } from './zones.ts';

/**
 * A street, stripped to the part that repeats.
 *
 * "Lot 20 Garnet Street" and "20 garnet st." are the same street written by
 * two people, and must be the same key. The house number goes, because it
 * is the one part guaranteed not to repeat; the village goes, because that
 * is the answer rather than the question.
 *
 * Returns '' when nothing useful is left — a bare lot number, a landmark
 * with no street in it — and nothing is remembered for those.
 */
export function streetKey(written: string, place = ''): string {
  let said = String(written ?? '')
    .toLowerCase()
    .replace(/[.,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!said) return '';

  // The village, where it was written alongside: "garnet street, kitty".
  const village = place.trim().toLowerCase();
  if (village) said = said.replace(new RegExp(`\\b${village.replace(/[^a-z0-9 ]/g, '')}\\b`, 'g'), ' ');

  said = said
    // A leading house or lot number, however it is written.
    .replace(/^(?:lot|plot|#|no\.?)?\s*\d+\s*[a-z]?\b/, ' ')
    // The common short forms, so "st" and "street" are one street.
    .replace(/\bst\b/g, 'street')
    .replace(/\brd\b/g, 'road')
    .replace(/\bave?\b/g, 'avenue')
    .replace(/\s+/g, ' ')
    .trim();

  // What is left has to NAME a street, not merely be words.
  //
  // "The yellow house by the mosque" is a perfectly good address and a
  // useless key: it will never be written the same way twice, and
  // remembering it teaches the base nothing. A street says so — street,
  // road, dam, scheme, avenue — and those are the ones worth keeping.
  //
  // SIX MORE WERE ADDED FROM THE MAP, and the six that were refused matter
  // as much. Georgetown was checked ward by ward: of the named ways the
  // street importer threw away, these are the ones on a road people live
  // on and whose only fault was the word they end in —
  //
  //   square    Dove Square, Self Help Square, Shirley Field Ridley Square
  //   field     First Field, Third Field, Fourth Field
  //   close     Sunflower Close, Beverly Close, Powis Close
  //   terrace   Walker Terrace, Bombay Terrace, Damanbeer Terrace
  //   oval      Hipani Oval, Anwa Oval, Burdas Oval
  //   court     Belvoir Court, Cedar Court
  //
  // Somebody lives at every one of those and could write it as their
  // address. What is still refused is refused on purpose:
  //
  //   BRIDGE, ROUNDABOUT, ENTRANCE, CORNER — a structure or a junction is
  //   not somewhere anybody lives, and a street row for one would let the
  //   base price a delivery to the middle of a river crossing. They belong
  //   in the LANDMARK book instead, which is where `bharrat jagdeo demerara
  //   river bridge` and `puriman bridge` already sit, both by hand.
  //
  //   This comment used to say the Berbice Bridge was already there as the
  //   reason. IT IS NOT, in either book, and nor is Kitty Roundabout. Both
  //   are real pickup points and both are still missing — but the gap is in
  //   the landmark book and not in this word list, which is why the words
  //   stay refused here.
  //
  //   WEG, STRAAT, OOST, WEST, POLDER — Citroenstraat, Doekhieweg,
  //   Nurserystraat. Those are Nieuw Nickerie, across the Corentyne. The
  //   tiles reach over the border and the importer already leaves what it
  //   finds there alone; teaching this list Dutch would undo that.
  //
  // And the ones that look like gaps and are not: `Lot 45` is a house
  // number, not a street. The map tags 84 WAYS that way, which are 25
  // DISTINCT NAMES — `Lot 36` through `Lot 60` — and this comment used to
  // give the 84 alone, which reads as though 84 names were being thrown
  // away. A bare `Dam` is three letters and names nothing. `Plantain Walk`
  // has its word and is still refused below, because the tariff prices a
  // village by that name and the village keeps it.
  if (said.length < 4) return '';
  if (
    !/\b(street|road|avenue|lane|dam|scheme|highway|drive|place|way|circle|crescent|boulevard|alley|walk|square|field|close|terrace|oval|court)\b/.test(
      said,
    )
  ) {
    return '';
  }
  // A village the tariff already knows is not a street worth remembering —
  // but only when the whole name IS that village.
  //
  // This used to refuse any name the tariff could find a place inside, and
  // the tariff finds places inside a great many street names: Mocha Road
  // was refused as Mocha, Providence Road as Providence, Eccles Road as
  // Eccles, Diamond Sea Dam as Diamond, and once Linden was priced, Wismar
  // Street as Wismar. The matcher also reaches — Temple Street was refused
  // as "Tempie", Perry Street as "Perth", Cross Street as "Ross". 147 real
  // street names across the index, about one in ten, thrown away for being
  // named after somewhere.
  //
  // The rule was never needed for the case it describes. A bare village
  // name cannot get this far: the street-type word above is required, and
  // "Kitty" has none. What it does still catch is a village whose own name
  // carries a street-type word — the tariff has a place called New Scheme —
  // and for that an exact match is enough.
  const known = findZone(said);
  if (known.kind === 'found' && plain(known.match.place) === plain(said)) return '';

  return said;
}

/** Everything the base would need to say about a remembered street. */
export type StreetGuess = { place: string; seen: number };
