/**
 * Which tariff name a map node is, decided by where the node is.
 *
 * Its own file because it is a rule rather than a step, and because
 * `streets.ts` surveys the whole coast the moment it is imported - a rule
 * nothing can import is a rule nothing can test.
 */
import { findZone, tariff, plain } from './zones.ts';
import { coordsFor } from './place-coords.ts';

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const l1 = (a.lat * Math.PI) / 180;
  const l2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(l1) * Math.cos(l2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * How far a map node may sit from the tariff coordinate of the name it is
 * given, before the name is refused.
 *
 * Twelve kilometres is deliberately loose. It is not trying to check that a
 * coordinate is good - plenty of them come from a school or a health centre
 * a kilometre or two from the village centre, and that is fine. It is only
 * trying to catch a node being handed the name of somewhere else entirely,
 * and the four cases that were happening were 15, 43, 50 and 50 km out.
 */
export const SAME_PLACE_KM = 12;

/**
 * The words a tariff name may add to say WHICH of two places it is.
 *
 * This is the tariff's own vocabulary for the thing, read off the names it
 * already carries: Friendship East Coast, Friendship East Bank, Hope West
 * Coast Berbice, Bush Lot Corentyne, Stanleytown Canje, Noitgedacht Linden
 * Highway. Anything else a longer name adds is part of a different village's
 * name rather than a stretch of road.
 */
export const STRETCHES = new Set([
  'east coast',
  'east bank',
  'west coast',
  'west bank',
  'east coast demerara',
  'east bank demerara',
  'west coast demerara',
  'west bank demerara',
  'west coast berbice',
  'east bank essequibo',
  'essequibo',
  'canje',
  'corentyne',
  'linden highway',
  'georgetown',
  'near',
  'far',
]);

/**
 * Which tariff name a map node actually is, decided by WHERE THE NODE IS.
 *
 * This used to be `findZone(name)` and nothing else, which cannot work for a
 * name that means more than one place - and the tariff is full of those, by
 * design, because Berbice was disambiguated into `Bush Lot Corentyne` and
 * `Friendship East Coast` precisely so a customer could be asked which.
 *
 * The importer had the one thing that settles it and was not using it. A map
 * node called `Hope` in West Coast Berbice went through `findZone`, which
 * answered with the EAST COAST Hope - exact matches win - and the node's
 * streets were filed under a village seventy kilometres away and $4,300
 * cheaper. Thirty-four rows of the committed file were wrong that way.
 *
 * So: gather every tariff name built on what the node is called, and take
 * the one whose own coordinate is nearest the node. If the nearest is still
 * a long way off, the tariff has no name for this node and it gets no
 * marker - which is the honest answer and the one that made the missing
 * `Bush Lot West Coast Berbice` visible instead of silently mispricing it.
 */
/**
 * Every tariff name that could be THIS name somewhere else.
 *
 * Exported because two other things need exactly this question answered and
 * must not answer it differently: the street importer, to pick which of them
 * a map node is, and scripts/splits.mjs, to count the names that mean two
 * places and hold one.
 */
export function familyFor(name: string): ReturnType<typeof tariff> {
  const said = plain(name);
  if (!said) return [];
  return tariff().filter((z) => {
    const n = plain(z.place);
    if (n === said) return true;
    if (!n.startsWith(said + ' ')) return false;
    return STRETCHES.has(n.slice(said.length + 1));
  });
}

export function tariffNameFor(mapName: string, at: { lat: number; lon: number }): string | null {
  const said = plain(mapName);
  if (!said) return null;

  // `Hope` gathers Hope, Hope Lowlands and Hope West Coast Berbice. Whole
  // words only, so Hopetown is a different place and not a candidate.
  //
  // And only a STRETCH may be added. Taking any longer name that starts the
  // same gathered Mary's Hope Corentyne for a node called Mary, and Friends
  // Retreat for one called Friends - different villages that happen to share
  // a first word. Both were refused in the end, for being eighty-eight and
  // nineteen kilometres away, so nothing was mispriced; but the refusal was
  // luck, and a Mary's Hope within twelve kilometres of a Mary would have
  // been named for its neighbour. It is the same fault as a word of an
  // address standing in for the address, one layer down.
  const family = familyFor(mapName);

  const placed: { place: string; km: number }[] = [];
  for (const z of family) {
    const point = coordsFor(z.place);
    if (!point) continue;
    placed.push({ place: z.place, km: km(at, { lat: point.latitude, lon: point.longitude }) });
  }
  placed.sort((a, b) => a.km - b.km);

  if (placed.length > 0) {
    return placed[0]!.km <= SAME_PLACE_KM ? placed[0]!.place : null;
  }

  // Nothing built on this name has a coordinate, so position cannot choose
  // and there is nothing to be gained by refusing: answer as this always
  // did, from the name alone.
  const known = findZone(mapName);
  return known.kind === 'found' ? known.match.place : null;
}
