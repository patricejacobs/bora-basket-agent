/**
 * Three jobs in a row that never got delivered, and the number is stopped.
 *
 * THE RULE, in Patrice's words: three consecutive orders not delivered from a
 * given telephone number, whether because nobody was there or because the
 * customer cancelled, blocks the number and lists it for review.
 *
 * WHAT A PRANK COSTS. Nothing, to whoever makes it. A car sent to an empty
 * house in Diamond is a 21 km round trip the associate is not paid for; the
 * same booking to Linden is 107 km each way, more road wasted than nine real
 * Diamond trips earn. A meal phoned in to a kitchen is food cooked and thrown
 * away. Everything is cash on delivery, so until this existed a prank cost its
 * author nothing at all and cost the person who drove out their afternoon.
 *
 * CONSECUTIVE, and that word is the whole design. A customer with forty
 * deliveries behind them who misses one is not a prankster; three in a row
 * with nothing delivered between them is a pattern no honest run of bad luck
 * explains. ANY delivered order breaks the run and the number starts clean,
 * which is why this counts a run and not a lifetime total.
 *
 * WHAT COUNTS, and what the base refuses to hold against anybody:
 *
 *     nobody at the door           counts   the trip was wasted
 *     the customer cancelled       counts   they called it off
 *     the KITCHEN cancelled        no       sold out is not the customer's doing
 *     STAFF cancelled              no       the shop's own decision
 *     a parcel refused on a code   no       it may have been the wrong door
 *     still open, not yet ended    no       it has no outcome to judge
 *
 * A number blocked for the kitchen running out of chicken would be the worst
 * thing this file could do, and `cancelled_by` already records which of the
 * three it was, so it does not have to guess.
 *
 * READ FROM THE ORDERS THEMSELVES. A tally kept somewhere else is a second
 * copy of a fact, and a second copy can disagree with the first: an order
 * corrected by hand, a job re-marked by an associate who tapped the wrong
 * button, a restore from a backup. Asked of the orders, the run cannot be
 * stale, and it is right about every order that was on the books before this
 * shipped.
 *
 * STAFF AND ASSOCIATES ARE NEVER BLOCKED. The shop's own people book test jobs
 * and cancel them; at the time of writing 29 of the 110 orders on the live base
 * are cancellations from the administrator's own number, testing the agent.
 * Whoever owns the shop must not be locked out of it by their own testing.
 */
import { config, type NoShowRule } from './config.ts';
import * as repo from './db/repo.ts';

export type Standing = {
  /** Undelivered jobs since the last delivered one. */
  run: number;
  /** The job numbers in that run, newest first, for staff to look at. */
  jobs: string[];
  /** Whether the base will take another booking from this number. */
  mayBook: boolean;
  /** Why staff stopped it by hand, in their own words, or ''. */
  blockedBy: string;
  /** Why the base is refusing. '' when it is not. */
  why: string;
};

/** Nobody at the shop is ever blocked by their own testing. */
export const isOurOwn = (phone: string): boolean => repo.isShopNumber(phone);

/**
 * Where a number stands with the shop.
 *
 * SWITCHED OFF, the run is still counted and a block a staff member put on by
 * hand still holds — only the arithmetic stops having the last word. That is
 * the shape Patrice asked for: see who it would have caught before it catches
 * anybody.
 */
export function standing(phone: string, rule: NoShowRule = config.noShow): Standing {
  const blockedBy = repo.blockReason(phone);
  const { jobs } = repo.undeliveredRun(phone);
  const run = jobs.length;
  const { blocking, limit } = rule;
  const tooMany = blocking && limit > 0 && run >= limit && !isOurOwn(phone);

  return {
    run,
    jobs,
    blockedBy,
    mayBook: !blockedBy && !tooMany,
    why: blockedBy
      ? `blocked by staff — ${blockedBy}`
      : tooMany
        ? `${run} jobs in a row were never delivered (${jobs.join(', ')})`
        : '',
  };
}

/**
 * Whether the next one costs them the service.
 *
 * ONE IS NOT A PATTERN. A phone dies in traffic, a gate is locked, somebody is
 * in the shower when the car pulls up. The warning exists so the person about
 * to lose the service hears it from the shop first, rather than finding out
 * when a booking is refused.
 *
 * AND IT IS SILENT WHILE THE RULE IS OFF. "After three the base stops taking
 * bookings" is a threat, and a threat the base will not carry out is a lie
 * told to a paying customer.
 */
export function shouldWarn(phone: string, rule: NoShowRule = config.noShow): boolean {
  const { blocking, warnAfter, limit } = rule;
  if (!blocking || warnAfter <= 0 || isOurOwn(phone)) return false;

  const run = repo.undeliveredRun(phone).jobs.length;
  return run >= warnAfter && (limit <= 0 || run < limit);
}

/**
 * The line a booking tool refuses with, or '' when the number may book.
 *
 * WHAT THE CUSTOMER IS TOLD is not what staff are told. A customer gets a
 * plain refusal and the way back, which is a person — because a number stopped
 * by arithmetic is exactly the case where arithmetic should not have the last
 * word.
 */
export function bookingRefusal(phone: string, rule: NoShowRule = config.noShow): string {
  const where = standing(phone, rule);
  if (where.mayBook) return '';

  if (where.blockedBy) {
    return (
      'This number cannot book at the moment — the base has stopped bookings from it ' +
      'and somebody at the base has to clear it. Say that plainly, do not say why, ' +
      'and do not argue the point.'
    );
  }

  return (
    `This number's last ${where.run} jobs were never delivered, and the shop stops at ` +
    `${rule.limit} in a row. Tell them a car went out and the job did not ` +
    'complete three times over, so the base needs somebody to clear the number before ' +
    'it can book again. Do not blame them for any one of those and do not offer to ' +
    'override it yourself — you cannot.'
  );
}

/** The warning that rides along with a booking that was allowed. */
export function warningNote(phone: string, rule: NoShowRule = config.noShow): string {
  if (!shouldWarn(phone, rule)) return '';

  const run = repo.undeliveredRun(phone).jobs.length;
  const { limit } = rule;
  return limit > 0
    ? `Tell them, kindly and once: the last ${run} jobs on this number were not delivered, ` +
        `and after ${limit} in a row the base stops taking bookings. Ask them to be at the door.`
    : `The last ${run} jobs on this number were not delivered.`;
}
