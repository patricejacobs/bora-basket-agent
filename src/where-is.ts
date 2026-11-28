/**
 * Exactly where a place is, for somebody who asked.
 *
 * The tariff knows what a village costs and which road it is on. Asked
 * "where is Eldorado", that gave "a village on the East Coast Demerara",
 * which is true and is not an answer: the East Coast Demerara corridor now
 * runs 184 kilometres, from Plaisance to the Suriname ferry.
 *
 * What makes a place findable on a coast road is its neighbours and its
 * distance — "sixty-eight kilometres out, between Belladrum and Golden
 * Fleece" is something a person can picture and check. All three come from
 * measurements already on disk: the road distances the fares are built
 * from, and the tariff's own corridors.
 *
 * Nothing here is invented. A place with no measured distance says so by
 * returning nothing for it, because a guess at where somewhere is is the
 * one thing the base has always refused.
 */
import fs from 'node:fs';
import path from 'node:path';
import { findZone, zones, type Zone } from './zones.ts';

export type PlaceFacts = {
  place: string;
  corridor: string;
  zone: string;
  fee: number;
  taxiOnly: boolean;
  /** Driving kilometres from Georgetown, where measured. */
  roadKm: number | null;
  /** Driving minutes from Georgetown, where measured. */
  minutes: number | null;
  /** The priced village just before it on the same road. */
  before: string | null;
  /** And the one just after. */
  after: string | null;
};

let table: Map<string, { km: number; minutes: number }> | null = null;

function distances(): Map<string, { km: number; minutes: number }> {
  if (table) return table;
  const out = new Map<string, { km: number; minutes: number }>();
  const take = (file: string, kmAt: number, minsAt: number): void => {
    const where = path.resolve(file);
    if (!fs.existsSync(where)) return;
    for (const line of fs.readFileSync(where, 'utf8').split(/\r?\n/).slice(1)) {
      const cells = line.split(',');
      const place = (cells[0] ?? '').trim().toLowerCase();
      const km = Number(cells[kmAt]);
      const minutes = Number(cells[minsAt]);
      if (!place || !Number.isFinite(km) || km <= 0 || out.has(place)) continue;
      out.set(place, { km, minutes: Number.isFinite(minutes) ? minutes : 0 });
    }
  };
  take('./data/road-distances.csv', 4, 5);
  take('./data/road-distances-added.csv', 2, 3);
  table = out;
  return out;
}

/** Forget the files, for a test that rewrites them. */
export function forgetDistances(): void {
  table = null;
}

/**
 * The villages either side of this one on its own road.
 *
 * Measured along the road rather than as the crow flies, because that is
 * how somebody travels and how they picture it. Only places the tariff
 * carries, so the answer names somewhere the customer can be expected to
 * have heard of.
 */
function neighbours(of: Zone, km: number): { before: string | null; after: string | null } {
  const road = distances();
  let before: { place: string; km: number } | null = null;
  let after: { place: string; km: number } | null = null;

  for (const z of zones()) {
    if (z.place === of.place || z.corridor !== of.corridor) continue;
    const theirs = road.get(z.place.toLowerCase());
    if (!theirs) continue;
    if (theirs.km < km && (!before || theirs.km > before.km)) {
      before = { place: z.place, km: theirs.km };
    }
    if (theirs.km > km && (!after || theirs.km < after.km)) {
      after = { place: z.place, km: theirs.km };
    }
  }
  return { before: before?.place ?? null, after: after?.place ?? null };
}

/** Everything the base can say about where a place is, or null. */
export function placeFacts(text: string): PlaceFacts | null {
  const found = findZone(text);
  if (found.kind !== 'found') return null;

  const measured = distances().get(found.match.place.toLowerCase());
  const around = measured
    ? neighbours(found.match, measured.km)
    : { before: null, after: null };

  return {
    place: found.match.place,
    corridor: found.match.corridor,
    zone: found.match.zone,
    fee: found.match.fee,
    taxiOnly: found.match.taxiOnly,
    roadKm: measured ? measured.km : null,
    minutes: measured && measured.minutes > 0 ? measured.minutes : null,
    before: around.before,
    after: around.after,
  };
}

/**
 * The same, in a sentence the agent can repeat without adding anything.
 *
 * Built here rather than left to the model because every part of it is a
 * measurement: a drive of an hour and a half is not a thing to be rounded
 * into "about an hour" by somebody guessing.
 */
export function describeWhere(facts: PlaceFacts): string {
  // "on the East Coast Demerara" is how a road is said; "on the Georgetown"
  // is not. The city is a place you are IN.
  const road =
    facts.corridor.toLowerCase() === 'georgetown'
      ? 'in Georgetown'
      : `on the ${facts.corridor}`;
  const inTown = facts.corridor.toLowerCase() === 'georgetown';
  const bits: string[] = [
    facts.place.toLowerCase() === facts.corridor.toLowerCase()
      ? `*${facts.place}* is the city itself`
      : `*${facts.place}* is ${road}`,
  ];

  // Not for a ward of the city. "Kitty is in Georgetown, 7.3 km from
  // Georgetown" is two answers to a question nobody asked, and "Georgetown
  // is in Georgetown, 4.4 km from Georgetown" is not even that.
  if (facts.roadKm !== null && !inTown) {
    const hours = facts.minutes === null ? '' : ` — about ${saidAsTime(facts.minutes)} by road`;
    bits.push(`${facts.roadKm} km from Georgetown${hours}`);
  }

  // "Between" only means something on a road.
  //
  // These neighbours are the places either side BY DISTANCE FROM
  // GEORGETOWN, which is how somebody travels a coast road and is nothing
  // at all inside a city. It told a customer that Kitty is "between South
  // Ruimveldt and Prashad Nagar" — two wards it does not touch, picked
  // because their distance from the centre happens to bracket its own.
  const between =
    inTown
      ? ''
      : facts.before && facts.after
        ? `between ${facts.before} and ${facts.after}`
        : facts.before
          ? `just past ${facts.before}`
          : facts.after
            ? `just before ${facts.after}`
            : '';
  if (between) bits.push(between);

  return `${bits.join(', ')}.`;
}

/** 95 minutes as "1 hour 35 minutes", which is how somebody says it. */
function saidAsTime(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourWord = hours === 1 ? '1 hour' : `${hours} hours`;
  return rest === 0 ? hourWord : `${hourWord} ${rest} minutes`;
}
