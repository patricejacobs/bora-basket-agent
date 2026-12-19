/**
 * Reading opening hours.
 *
 * Its own module because three callers need it and they cannot all import each
 * other: the agent's context, the catalogue tools, and the service menu that
 * lists which kitchens are cooking. STORE_HOURS is free text written for
 * customers to read, so parsing is best-effort by design — but it must fail to
 * 'unknown', never to a confident wrong answer.
 */
import { config } from './config.ts';

function formatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: config.store.timezone });
}

/**
 * Whether the shop is delivering, and when it next will be.
 *
 * STORE_HOURS is free text written for customers to read, so this is best-effort
 * by design — but it must fail to 'unknown', never to a confident wrong answer.
 * An earlier version took the last time in the string, which read Sunday's
 * closing time out of "Mon-Sat 8am-8pm, Sun 9am-4pm" and applied it to every day
 * of the week, telling Wednesday shoppers the shop shut at four.
 */
export type ShopStatus =
  /** `closesInMinutes` is null for a place that does not close at all. */
  | { state: 'open'; closesInMinutes: number | null }
  | {
      state: 'closed';
      /**
       * 'before' — today's deliveries have not begun.
       * 'after'  — they ran today and have finished.
       * 'off'    — the shop does not deliver at all today.
       *
       * Worth separating: "deliveries have finished for today" is a plain lie on
       * a day the shop was never open.
       */
      phase: 'before' | 'after' | 'off';
      /** "8:00am today", "8:00am tomorrow", "9:00am on Sunday" — null if unreadable. */
      opensAt: string | null;
    }
  | { state: 'unknown' };

const DAY_INDEX: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

const DAY_NAME = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

const DAY_WORD = /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?/gi;
const TIME = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/gi;

/** Minutes past midnight, or null when the text is not a time we understand. */
function toMinutes(rawHour: string, rawMinute: string | undefined, meridiem: string): number | null {
  let hour = Number(rawHour);
  const minute = Number(rawMinute ?? '0');
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 12 || minute > 59) return null;
  if (/pm/i.test(meridiem) && hour !== 12) hour += 12;
  if (/am/i.test(meridiem) && hour === 12) hour = 0;
  return hour * 60 + minute;
}

/** Minutes past midnight back into "8:00am", for reading out to a customer. */
function clockTime(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  const hour24 = Math.floor(wrapped / 60);
  const meridiem = hour24 < 12 ? 'am' : 'pm';
  const hour = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour}:${String(wrapped % 60).padStart(2, '0')}${meridiem}`;
}

/** Which days a fragment such as "Mon-Sat" or "Sun" covers. Empty means "unstated". */
function daysCovered(text: string): Set<number> {
  const days = new Set<number>();
  const found = [...text.matchAll(DAY_WORD)].map((m) => DAY_INDEX[(m[1] ?? '').toLowerCase()]);
  if (found.length === 0) return days;

  // A hyphen between the first two day words means a range: Mon-Sat is six days,
  // not two. Anything else is a plain list.
  const range = /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?\s*(?:-|–|—|to|thru|through)\s*(sun|mon|tue|wed|thu|fri|sat)/i;
  const asRange = text.match(range);
  if (asRange) {
    const from = DAY_INDEX[(asRange[1] ?? '').toLowerCase()];
    const to = DAY_INDEX[(asRange[2] ?? '').toLowerCase()];
    if (from !== undefined && to !== undefined) {
      // Walks forward so Fri-Mon wraps the weekend rather than coming out empty.
      for (let d = from; ; d = (d + 1) % 7) {
        days.add(d);
        if (d === to) break;
      }
      return days;
    }
  }

  for (const d of found) if (d !== undefined) days.add(d);
  return days;
}

type Clause = {
  /** Null means the clause names no days, so it covers every day. */
  days: Set<number> | null;
  shut: boolean;
  opens: number;
  closes: number;
};

/** "Mon-Sat 8am-8pm, Sun 9am-4pm" -> one clause per group of days. */
function parseHours(hours: string): Clause[] {
  const fragments = hours.split(/[,;]|\band\b/i).map((c) => c.trim()).filter(Boolean);
  const clauses: Clause[] = [];

  for (const fragment of fragments) {
    const covered = daysCovered(fragment);
    // A fragment naming no days applies to every day, but only when it is the
    // whole setting — otherwise it is a stray piece of a split gone wrong.
    const days = covered.size > 0 ? covered : fragments.length === 1 ? null : new Set<number>();
    if (days instanceof Set && days.size === 0) continue;

    if (/\bclosed\b/i.test(fragment)) {
      clauses.push({ days, shut: true, opens: 0, closes: 0 });
      continue;
    }

    const times = [...fragment.matchAll(TIME)];
    if (times.length < 2) continue;

    const first = times[0]!;
    const last = times[times.length - 1]!;
    const opens = toMinutes(first[1]!, first[2], first[3]!);
    let closes = toMinutes(last[1]!, last[2], last[3]!);
    if (opens === null || closes === null) continue;
    // A closing time at or before opening runs past midnight.
    if (closes <= opens) closes += 1440;

    clauses.push({ days, shut: false, opens, closes });
  }
  return clauses;
}

const clauseFor = (clauses: Clause[], day: number): Clause | undefined =>
  clauses.find((c) => c.days === null || c.days.has(day));

/**
 * The next time the shop opens, phrased for reading aloud.
 *
 * Looked up rather than left to the model, because working "Sun 9:00am" out of
 * a hours string on a Saturday night is exactly the sort of arithmetic that
 * quietly comes back wrong.
 */
function nextOpening(clauses: Clause[], today: number): string | null {
  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = (today + ahead) % 7;
    const clause = clauseFor(clauses, day);
    if (!clause || clause.shut) continue;
    const when = ahead === 1 ? 'tomorrow' : `on ${DAY_NAME[day]}`;
    return `${clockTime(clause.opens)} ${when}`;
  }
  return null;
}

/** Minutes past midnight where the shop is, or null if the clock cannot be read. */
export function minutesIntoTheDay(now = new Date()): number | null {
  const parts = formatter({ hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  // Some ICU builds render midnight as 24.
  return (hour % 24) * 60 + minute;
}

/**
 * When a place opens and closes today, in minutes past midnight.
 *
 * 'shut' is a day it does not trade. Null is a place with no opening time to
 * speak of: round the clock, or hours nobody can read.
 */
export function opensTodayAt(
  hoursText: string,
  now = new Date(),
): { opens: number; closes: number } | 'shut' | null {
  const hours = hoursText.trim();
  if (!hours || ALWAYS_OPEN.test(hours)) return null;
  const today = DAY_INDEX[
    formatter({ weekday: 'short' }).format(now).slice(0, 3).toLowerCase()
  ];
  const clauses = parseHours(hours);
  if (today === undefined || clauses.length === 0) return null;
  const clause = clauseFor(clauses, today);
  if (!clause || clause.shut) return 'shut';
  return { opens: clause.opens, closes: clause.closes };
}

/** The shop's own hours. */
export function shopStatus(now = new Date()): ShopStatus {
  return hoursStatus(config.store.hours, now);
}

/**
 * The same reading applied to any hours string.
 *
 * Restaurants each keep their own hours — a roti shop shutting at three and a
 * fast-food counter open till eleven — so this takes the text rather than
 * reaching for the shop's configuration.
 */
/**
 * Round the clock, however somebody wrote it.
 *
 * Checked before the day parser, which has no way to express a day with no
 * end: "12:00am - 11:59pm" leaves a minute shut at midnight and reads like a
 * loophole when quoted to a customer. This is also what customers are shown
 * verbatim, so the setting has to be a phrase a person would actually write.
 */
const ALWAYS_OPEN =
  /^(we(\s|')?re\s+)?(open\s+)?(24\s*\/\s*7|24\s*h(ou)?rs?(\s+a\s+day)?|always\s+open|open\s+all\s+day|round\s+the\s+clock)\.?$/i;

export function hoursStatus(hoursText: string, now = new Date()): ShopStatus {
  const hours = hoursText.trim();
  if (!hours) return { state: 'unknown' };

  // Nothing to compare against a clock: there is no closing time to count down
  // to, so `closesInMinutes` is null rather than a number that would make the
  // agent warn about a closing that never comes.
  if (ALWAYS_OPEN.test(hours)) return { state: 'open', closesInMinutes: null };

  const today = DAY_INDEX[
    formatter({ weekday: 'short' }).format(now).slice(0, 3).toLowerCase()
  ];
  if (today === undefined) return { state: 'unknown' };

  const parts = formatter({ hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const nowHour = Number(parts.find((p) => p.type === 'hour')?.value);
  const nowMinute = Number(parts.find((p) => p.type === 'minute')?.value);
  if (!Number.isFinite(nowHour) || !Number.isFinite(nowMinute)) return { state: 'unknown' };
  // Some ICU builds render midnight as 24.
  const nowMinutes = (nowHour % 24) * 60 + nowMinute;

  const clauses = parseHours(hours);
  if (clauses.length === 0) return { state: 'unknown' };

  // Small hours of a session that began yesterday evening: at 00:30 under
  // "6pm - 2am" the shop is open, and the clock reads before opening time.
  const yesterday = clauseFor(clauses, (today + 6) % 7);
  if (yesterday && !yesterday.shut && yesterday.closes > 1440 && nowMinutes + 1440 < yesterday.closes) {
    return { state: 'open', closesInMinutes: yesterday.closes - nowMinutes - 1440 };
  }

  const clause = clauseFor(clauses, today);
  // Today is not in the hours at all, or is named as a closed day.
  if (!clause || clause.shut) {
    return { state: 'closed', phase: 'off', opensAt: nextOpening(clauses, today) };
  }

  if (nowMinutes < clause.opens) {
    return { state: 'closed', phase: 'before', opensAt: `${clockTime(clause.opens)} today` };
  }
  if (nowMinutes >= clause.closes) {
    return { state: 'closed', phase: 'after', opensAt: nextOpening(clauses, today) };
  }
  return { state: 'open', closesInMinutes: clause.closes - nowMinutes };
}
