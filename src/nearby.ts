/**
 * Who is near a job, worked out from where people finished rather than from
 * where their phones say they are.
 *
 * No live location. A shared pin is a courtesy that goes stale in silence —
 * somebody shares one at eight, drives for an hour, and dispatch still
 * believes they are standing where they started. A completed delivery is a
 * different kind of fact: that associate WAS at that address, and the order
 * records the minute. Five minutes old it is almost certainly still true;
 * forty minutes old it means nothing, and the rules below say so rather than
 * pretending otherwise.
 *
 * Two circles, from the delivery tariff:
 *
 *   the band    - "East Bank near". The same few kilometres.
 *   the stretch - "East Bank". The same road, further along.
 *
 * Neither needs a pin at either end, which matters: most addresses in this
 * shop arrive as words.
 *
 * The second circle used to be the TRUNK, and the trunk is not a place.
 * Berbice is all one trunk - `East Coast Demerara` - because that is the
 * road its fares are measured along, so the second circle round a job in
 * Corriverton held every village from Georgetown to Moleson Creek, a
 * hundred and ninety of them across a hundred and eighty kilometres. And
 * the Linden trunk is `East Bank Demerara`, so the second circle round a
 * Linden job was every driver on the East Bank, which means Georgetown, a
 * hundred kilometres away and up a different road entirely.
 *
 * A fare is right to read the trunk; a job going out to the nearest people
 * is not. See `stretch` in zones.ts.
 */
import * as repo from './db/repo.ts';
import { findZone } from './zones.ts';

export type Place = {
  /** The band: the same few kilometres of one road. */
  zone: string;
  /** The stretch: the same road, further along. Not the pricing trunk. */
  stretch: string;
};

/** Where an address sits, or null when the tariff does not recognise it. */
export function placeOf(said: string): Place | null {
  if (!said.trim()) return null;
  const found = findZone(said);
  return found.kind === 'found'
    ? { zone: found.match.zone, stretch: found.match.stretch }
    : null;
}

/**
 * Where a job begins — the point an associate has to get to.
 *
 * A parcel and a taxi start where they are collected. A delivery starts at
 * whoever is cooking or packing it, which is why the outlet's own pickup
 * address is read before anything else: the customer's address is where the
 * job ENDS, and sending the nearest associate to the far end of it would be
 * worse than sending nobody in particular.
 */
export function jobStartsAt(order: repo.OrderRecord): Place | null {
  if (order.kind === 'parcel' || order.kind === 'taxi') {
    return placeOf(order.pickup?.address ?? '');
  }
  return placeOf(order.outlet?.pickupAddress ?? '');
}

/** Where a finished job left the associate: its destination, not its pickup. */
export function jobEndedAt(order: repo.OrderRecord): Place | null {
  return (
    placeOf(order.deliveryZone) ??
    placeOf(order.address) ??
    placeOf(order.location?.label ?? '')
  );
}

export type Standing = {
  phone: string;
  /** Null when they have never finished a job we can place. */
  at: Place | null;
  /** Minutes since they finished it; Infinity when there is nothing to go on. */
  minutesAgo: number;
  /**
   * The base they work FROM, which is a different kind of fact from `at`.
   *
   * `at` is a claim about where somebody is, and it expires - that is the
   * whole argument of this file. A base expires of nothing, because it says
   * where they work and not where they are standing. So it carries no
   * `minutesAgo` and is never compared against one.
   *
   * Null when they have no base, or when the tariff cannot place the words
   * written in it.
   */
  base: Place | null;
};

/** Where each associate last finished something, and how long ago. */
export function standings(phones: string[], now = Date.now()): Standing[] {
  return phones.map((phone) => {
    const base = placeOf(repo.associateBase(phone));
    const last = repo.lastDelivered(phone);
    if (!last) {
      return { phone, at: null, minutesAgo: Number.POSITIVE_INFINITY, base };
    }
    const finishedAt = repo.deliveredAt(last.orderNo) || last.placedAt;
    const ms = now - new Date(finishedAt).getTime();
    return {
      phone,
      at: jobEndedAt(last),
      minutesAgo: Number.isFinite(ms) ? ms / 60_000 : Number.POSITIVE_INFINITY,
      base,
    };
  });
}

export type Stage = 'band' | 'corridor' | 'everyone';

/**
 * Who should be offered this job at this stage.
 *
 * Each stage includes the one before it, because the point of widening is to
 * add people rather than to take the job away from whoever is already looking
 * at it. The caller skips anybody it has already told.
 *
 * A job whose start the tariff cannot place has no first or second stage at
 * all - everybody is equally near an address nobody recognises - so it goes
 * straight out to all of them.
 *
 * An associate who has finished nothing is not penalised for a quiet morning,
 * but they are no longer invisible either: a BASE puts them in the first
 * circle for their own town without any claim about where they are standing.
 * That was the whole of what Linden was missing - a quiet morning there is
 * most mornings, and every booking in the town was going out to Georgetown.
 */
export function stagePool(
  start: Place | null,
  people: Standing[],
  stage: Stage,
  limits: { bandMinutes: number; corridorMinutes: number },
): string[] {
  if (stage === 'everyone' || !start) return people.map((p) => p.phone);

  if (stage === 'band') {
    return people
      .filter(
        (p) =>
          // Where they finished, if that is still worth anything...
          (p.at?.zone === start.zone && p.minutesAgo <= limits.bandMinutes) ||
          // ...or the town they work from, which is worth something always.
          //
          // A base in Linden means the Linden drivers are the FIRST people
          // asked about a Linden job, every time, and not only in the five
          // minutes after one of them drops somebody off. Without this a
          // town a hundred kilometres from Georgetown had no first circle
          // at all: no driver there had finished a job in the last five
          // minutes, so every Linden booking fell through to the corridor -
          // which for Linden is the East Bank, meaning Georgetown - and
          // then to everybody.
          p.base?.zone === start.zone,
      )
      .map((p) => p.phone);
  }

  return people
    .filter(
      (p) =>
        (p.at?.stretch === start.stretch && p.minutesAgo <= limits.corridorMinutes) ||
        p.base?.stretch === start.stretch,
    )
    .map((p) => p.phone);
}

/** How a staged offer is described in the log and the tests. */
export function describeStage(stage: Stage, start: Place | null): string {
  if (!start) return 'everyone (the pickup is not in the tariff)';
  if (stage === 'band') return `just ${start.zone}`;
  if (stage === 'corridor') return `the ${start.stretch}`;
  return 'everyone';
}
