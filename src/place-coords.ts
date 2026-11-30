/**
 * Where each place in the tariff actually is.
 *
 * The tariff knows what a village costs and which corridor it is on. It does
 * not know where it is, which is why a pin dropped in Uitvlugt could sit on
 * an order priced for Mocha without anything noticing.
 *
 * Two files answer it, both already in the repository, both written once by
 * tools that are not run at boot:
 *
 *   data/zone-coordinates-review.csv  — geocoded when the tariff was audited
 *   data/places-found.csv             — the places `npm run roads` located
 *
 * Only rows marked `ok` are read. A geocode nobody trusts is not a fact to
 * accuse a customer with, and the coverage is deliberately partial: 151 of
 * the 185 priced places have a confident coordinate, and the other 34 are
 * simply not checkable. Silence is the right answer there — a false
 * accusation about somebody's own address is worse than no check at all.
 *
 * Loaded once, at first use. Nothing writes here; to fill a gap, pin the
 * village and re-run the geocoder.
 */
import { findZone, tariff, stretchOfBand } from './zones.ts';
import fs from 'node:fs';
import path from 'node:path';

export type Point = { latitude: number; longitude: number };

let loaded: Map<string, Point> | null = null;

let refused: string[] = [];

const readCsv = (file: string, latAt: number, lngAt: number, statusAt: number): [string, Point][] => {
  const out: [string, Point][] = [];
  let text = '';
  try {
    text = fs.readFileSync(path.resolve(file), 'utf8');
  } catch {
    // Not every deployment carries the review files. The check simply has
    // less to say.
    return out;
  }
  for (const line of text.split(/\r?\n/).slice(1)) {
    if (line.trim() === '' || line.startsWith('#')) continue;
    const cells = line.split(',');
    const place = (cells[0] ?? '').trim();
    // The status column differs between the two files and the last column is
    // the fallback, since `places-found.csv` ends with its verdict.
    // -1 means the verdict is the LAST column, which is how
    // places-found.csv is shaped. It cannot be read by index: the column
    // before it holds a quoted address with commas inside, so a plain split
    // puts the row's own fields at shifting positions.
    const status = (statusAt < 0 ? cells[cells.length - 1] : cells[statusAt] ?? '')?.trim() ?? '';
    const latitude = Number(cells[latAt]);
    const longitude = Number(cells[lngAt]);
    // `ok` is a geocoder's verdict. `corrected` is a person's.
    //
    // Two rows were wrong in a way the gate could not see. Free and Easy was
    // matched to a Free and Easy on WAKENAAM - an Essequibo island a car
    // cannot drive to - and marked `ok`, which is the more dangerous of the
    // two states because nothing invites a second look at it. Belle Vue was
    // marked `missing` with its columns empty, so this skipped it and the
    // fall-through took the only Belle Vue the measured file held, a hamlet
    // 66 km away on the West Coast of Berbice.
    //
    // Putting `ok` on a hand-fixed row would have worked and lost the
    // distinction: the next audit would read it as its own and geocode over
    // it. A person's correction outranks a match and has to say so.
    if (place === '' || (status !== 'ok' && status !== 'corrected')) continue;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    // The country centroid, which Google hands back for anything it cannot
    // place. Refused when the files were written and refused again here, in
    // case an older copy carries one.
    if (Math.abs(latitude - 4.86) < 0.01 && Math.abs(longitude + 58.93) < 0.01) continue;
    out.push([place, { latitude, longitude }]);
  }
  return out;
};

function all(): Map<string, Point> {
  if (loaded) return loaded;
  const map = new Map<string, Point>();
  // The audit file first; the roads file fills what it could not place.
  for (const [place, point] of readCsv('./data/zone-coordinates-review.csv', 4, 5, 7)) {
    map.set(place.toLowerCase(), point);
  }
  // And the places located for the road distances, which is everything
  // priced since that review: the Berbice coast, the Corentyne and Linden.
  // Without these a car coming free at Corriverton cannot be matched to a
  // passenger at Crabwood Creek four kilometres away, because the shop has
  // nothing else that knows where either of them is.
  for (const [place, point] of readCsv('./data/road-distances-added.csv', 5, 6, 8)) {
    if (!map.has(place.toLowerCase())) map.set(place.toLowerCase(), point);
  }

  for (const [place, point] of readCsv('./data/places-found.csv', 3, 4, -1)) {
    if (!map.has(place.toLowerCase())) map.set(place.toLowerCase(), point);
  }
  loaded = inTheRightPartOfTheCountry(map);
  return loaded;
}

/**
 * How far a coordinate may be from anything on its OWN stretch of road.
 *
 * Measured rather than chosen. Of the 425 located places, exactly one sits
 * more than 40 km from its nearest neighbour on its own stretch, and the
 * next worst is Moblissa at 27.7 km - which is honest, because Moblissa
 * really is the far end of the Linden highway. So 40 km catches the fault and
 * nothing legitimate.
 */
const WRONG_PART_OF_THE_COUNTRY_KM = 40;

/**
 * Refuses a coordinate that is in the wrong half of Guyana.
 *
 * The sources above are tried in order and the first one with a usable row
 * wins. That fall-through is how a village ends up holding a same-named
 * place's position: the audit file marks the one it could not find as
 * `missing`, this skips it, and the NEXT file offers a node of the same name
 * from a survey two hundred kilometres away.
 *
 * It happened twice in one day. Belle Vue is a West Bank Demerara row and was
 * located on the West Coast of Berbice, 66 km off. Sisters is a West Bank row
 * at $4,000 and was located beside the Sisters in Berbice - 90 km from
 * anything on the West Bank, and close enough to New Amsterdam that a pin
 * dropped there came back as Sisters at 0.3 km. A passenger in Berbice would
 * have been priced a West Bank fare.
 *
 * So a coordinate now has to be NEAR SOMETHING ON ITS OWN ROAD, and one that
 * is not is refused and named. 40 km is loose on purpose - it catches the
 * wrong half of the country and leaves judgement about anything tighter to a
 * person. Belle Vue at 66 km would have been caught; a 30 km version of this
 * mistake still would not be, and saying so is part of shipping it.
 */
function inTheRightPartOfTheCountry(map: Map<string, Point>): Map<string, Point> {
  const onStretch = new Map<string, { at: Point; stretch: string }[]>();
  for (const z of tariff()) {
    const at = map.get(z.place.toLowerCase());
    if (!at) continue;
    const stretch = stretchOfBand(z.zone);
    const seen = onStretch.get(stretch) ?? [];
    seen.push({ at, stretch });
    onStretch.set(stretch, seen);
  }

  refused = [];
  for (const z of tariff()) {
    const key = z.place.toLowerCase();
    const at = map.get(key);
    if (!at) continue;
    const stretch = stretchOfBand(z.zone);
    const others = (onStretch.get(stretch) ?? []).filter((o) => o.at !== at);
    if (others.length === 0) continue; // nothing to measure against.
    let best = Infinity;
    for (const o of others) {
      const km = straightKm(at, o.at);
      if (km < best) best = km;
    }
    if (best > WRONG_PART_OF_THE_COUNTRY_KM) {
      refused.push(`${z.place} (${best.toFixed(0)} km from anything on the ${stretch})`);
      map.delete(key);
    }
  }

  if (refused.length > 0) {
    console.log(
      `[places] ${refused.length} coordinate(s) refused for being in the wrong part of ` +
        `the country: ${refused.join(', ')}`,
    );
  }
  return map;
}

/** What the last load refused, and how far out it was. */
export function coordinatesRefused(): string[] {
  return [...refused];
}

/** Where a tariff place is, or null when nobody has placed it confidently. */
export function coordsFor(place: string): Point | null {
  return all().get(place.trim().toLowerCase()) ?? null;
}

/** How many places can be checked at all — reported by /health. */
export function placesLocated(): number {
  return all().size;
}

/** The tariff place nearest a pin, for saying what somewhere actually IS. */
export function nearestPlace(pin: Point): { place: string; km: number } | null {
  let best: { place: string; km: number } | null = null;
  for (const [key, point] of all()) {
    const km = straightKm(pin, point);
    if (!best || km < best.km) best = { place: key, km };
  }
  if (!best) return null;
  // Back to the tariff's own spelling, since the map is keyed in lower case.
  //
  // The comment said this and the code did not do it, which nobody noticed
  // while the only readers were comparing names. The first caller to SHOW
  // one to a customer got "beterverwagting", and the first to write one
  // down wrote a pickup nobody would recognise on a card.
  const named = findZone(best.place);
  return named.kind === 'found' ? { place: named.match.place, km: best.km } : best;
}

/** Straight-line kilometres. The same haversine location.ts uses. */
export function straightKm(a: Point, b: Point): number {
  const R = 6371;
  const rad = (d: number): number => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
