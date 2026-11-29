/**
 * The car that is already going out there.
 *
 * A trip to Moleson Creek is $18,500 for a drive of two hours fifty-seven
 * minutes — and then the same drive back with nobody in the car. The tariff
 * charges for one direction because that is all a customer is buying, and
 * nothing anywhere knew about the other one.
 *
 * It matters most where nobody is based. No associate works past Mahaicony,
 * so a passenger in Berbice cannot be sent a car at all: the honest answer
 * to them has always been "nobody is on duty". But after somebody books a
 * trip out that way, a car IS going there, and the base can say when. That
 * turns the emptiest part of the operation into the only way the far end
 * gets served.
 *
 * Three rules it keeps:
 *
 *   - **Nothing is promised.** The time is worked out from road distances
 *     and the trip has not happened yet. Every message says "due", never
 *     "will be", and the passenger is told it is somebody else's trip
 *     finishing.
 *   - **One car, one passenger.** The claim is a write that fails if
 *     somebody else got there first, because two people told the same car
 *     is coming is one person left on a road.
 *   - **It is only ever an offer.** Nothing here books anything; it answers
 *     a question that used to have no answer, and the passenger decides.
 */
import * as repo from './db/repo.ts';
import fs from 'node:fs';
import path from 'node:path';
import { findZone, fareBetween } from './zones.ts';
import { t, type Language } from './language.ts';
import { coordsFor, straightKm } from './place-coords.ts';
import type { OutboundMessage } from './channels/types.ts';

/** How far from the pickup a waiting car still counts as "out there". */
const NEAR_KM = 25;

/* ------------------------------------------------------ how long the drive is */

let minutes: Map<string, number> | null = null;

/**
 * Driving minutes from Georgetown, per place, from the same files the fares
 * are measured with.
 *
 * Read lazily and kept, because this is asked once per booking and the
 * files do not change while the base is running.
 */
function minutesFromTown(): Map<string, number> {
  if (minutes) return minutes;
  const out = new Map<string, number>();
  const take = (file: string, at: number): void => {
    const where = path.resolve(file);
    if (!fs.existsSync(where)) return;
    for (const line of fs.readFileSync(where, 'utf8').split(/\r?\n/).slice(1)) {
      const cells = line.split(',');
      const place = (cells[0] ?? '').trim().toLowerCase();
      const mins = Number(cells[at]);
      if (place && Number.isFinite(mins) && mins > 0 && !out.has(place)) out.set(place, mins);
    }
  };
  take('./data/road-distances.csv', 5);
  take('./data/road-distances-added.csv', 3);
  minutes = out;
  return out;
}

/** Georgetown's own, so a trip starting in town is not charged the city crawl twice. */
const TOWN_MINUTES = 9;

/**
 * Roughly how long this trip takes, by the same reasoning the fare uses.
 *
 * Two places on one road are the difference between them; two on different
 * roads go through Georgetown, so they are added. Null when either end has
 * no measured time, because a guess at an arrival time is worse than no
 * arrival time — it would put a passenger on a kerb at the wrong hour.
 */
export function driveMinutes(from: string, to: string): number | null {
  const table = minutesFromTown();
  const named = (text: string): { place: string; mins: number } | null => {
    const found = findZone(text);
    if (found.kind !== 'found') return null;
    const mins = table.get(found.match.place.toLowerCase());
    return mins === undefined ? null : { place: found.match.place, mins };
  };

  const a = named(from);
  const b = named(to);
  if (!a || !b) return null;

  // The TRUNK, not the stretch, and the suite caught me moving it.
  //
  // This is the same arithmetic as a fare: two places on one road out of
  // town are a difference apart and two on different roads are a sum through
  // town. New Amsterdam and Corriverton are different STRETCHES - New
  // Amsterdam and Canje, and the Corentyne - and reading the stretch here
  // made the drive between them 266 minutes instead of 156, because it
  // routed the car home through Georgetown and back out.
  //
  // Where somebody IS is the stretch. Which road their distance is measured
  // along is the trunk. This wants the second.
  const trunkOf = (place: string): string => {
    const found = findZone(place);
    return found.kind === 'found' ? found.match.corridor : '';
  };
  const sameRoad =
    trunkOf(a.place) === trunkOf(b.place) ||
    trunkOf(a.place) === 'Georgetown' ||
    trunkOf(b.place) === 'Georgetown';

  const mins = sameRoad
    ? Math.abs(a.mins - b.mins)
    : a.mins + b.mins - TOWN_MINUTES;
  return Math.max(5, Math.round(mins));
}

/* ------------------------------------------------------------- writing it down */

/**
 * A car has been sent somewhere, so note where it will be and when.
 *
 * Called when the job goes out rather than when it is accepted: the
 * estimate is about the road, not about how quickly somebody taps.
 */
export function noteCarGoingOut(orderNo: string, now = new Date()): boolean {
  const order = repo.findOrder(orderNo);
  if (!order || order.kind !== 'taxi') return false;

  const to = order.address?.trim() ?? '';
  const from = order.pickup?.address?.trim() ?? '';
  if (!to) return false;

  const where = findZone(to);
  if (where.kind !== 'found') return false;

  const mins = driveMinutes(from || 'Georgetown', to);
  if (mins === null) return false;

  repo.noteCarGoingOut(
    orderNo,
    where.match.place,
    new Date(now.getTime() + mins * 60_000),
    order.driverPhone ?? '',
    now,
  );
  return true;
}

/** The trip is over, or called off, so it is not coming free there. */
export function carHasArrived(orderNo: string): void {
  repo.clearCarGoingOut(orderNo);
}

/* ------------------------------------------------------------------ the offer */

export type ComingFree = {
  leg: repo.ReturnLeg;
  /** How far the pickup is from where the car will be. */
  km: number;
  /** What the trip they are asking for would cost. */
  fare: number | null;
};

/**
 * The soonest car due near this pickup, if there is one.
 *
 * Near rather than exact, because a passenger at Crabwood Creek is served
 * by a car finishing at Corriverton four kilometres away — and because the
 * far end has few enough named places that insisting on the same one would
 * answer almost nobody.
 */
export function carDueNear(
  pickup: string,
  destination: string,
  now = new Date(),
): ComingFree | null {
  const here = findZone(pickup);
  if (here.kind !== 'found') return null;
  const at = coordsFor(here.match.place);

  let best: ComingFree | null = null;
  for (const leg of repo.carsComingFree(now)) {
    const theirs = coordsFor(leg.place);
    const km =
      leg.place.toLowerCase() === here.match.place.toLowerCase()
        ? 0
        : at && theirs
          ? straightKm(at, theirs)
          : Infinity;
    if (km > NEAR_KM) continue;
    if (best && best.km <= km) continue;
    best = {
      leg,
      km: Math.round(km * 10) / 10,
      fare: fareBetween(here.match.place, destination)?.fee ?? null,
    };
  }
  return best;
}

/** The time, as the base writes times everywhere else. */
function clockFor(iso: string, timezone: string): string {
  // 'numeric', not '2-digit': the receipt writes 2:12 pm and this was
  // writing 03:56 pm beside it.
  return new Date(iso).toLocaleTimeString('en-GB', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: timezone,
  });
}

/**
 * What the base says about it.
 *
 * Said as somebody else's trip finishing, because that is what it is. A
 * passenger who is told "your car is on the way" and then waits three hours
 * has been lied to; one who is told a car is due at Corriverton about ten
 * to three can decide for themselves.
 */
export function comingFreeMessage(
  found: ComingFree,
  lang: Language,
  timezone: string,
): OutboundMessage {
  return {
    kind: 'text',
    text: t(found.fare === null ? 'taxi_car_due_nofare' : 'taxi_car_due', lang, {
      place: found.leg.place,
      clock: clockFor(found.leg.freeAt, timezone),
      nl: String.fromCharCode(10),
    }),
  };
}
