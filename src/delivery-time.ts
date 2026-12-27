/**
 * A delivery time the customer did not ask for is not filed.
 *
 * WHAT THE BASE ALREADY CHECKED, at the moment an order is placed: that the
 * time can be read at all, that it is not in the past, and that it is not
 * more than a week out. Three real teeth, all of them at the edges.
 *
 * WHAT NOTHING CHECKED is the middle, which is the part that matters: whether
 * the clock time written down is the time the customer actually asked for.
 * The customer says "five in the evening", the agent writes five in the
 * morning, and the base sees a perfectly valid timestamp twelve hours away
 * and takes it. Or nobody mentioned a time at all and the agent filled the
 * field in because the field was there. The instructions say both of those
 * plainly - "a bare hour is half a time", "never invent a time they did not
 * ask for" - and an instruction is a request.
 *
 * SO THEIR OWN WORDS ARE THE AUTHORITY, the way their own figure is the
 * authority for a price they named.
 *
 * NOT JUST THIS TURN, and here it differs from the money rule. A price
 * repeated from an earlier order is forbidden; a delivery time agreed three
 * messages ago is the whole point of having asked. The shop asks "when would
 * you like it?", they answer, and the order is placed a turn or two later -
 * so the recent conversation is the source, not the last message.
 *
 * AND A VAGUE ANSWER IS STILL AN ANSWER. The instructions tell the agent to
 * work a clock time out of "after work" and pass their own words alongside
 * it, which is the right design: the person at the door needs to read what
 * they actually said. So a phrase like that is a WIDE band here, not silence
 * - it permits a working day and refuses three in the morning.
 *
 * GENEROUS WHEREVER IT IS UNSURE, because every refusal costs a real order.
 * Both readings of a bare hour stand unless the customer's own words settle
 * which, a named part of the day is taken at its widest, and an hour either
 * side is allowed on top. The fault being caught is a time nobody mentioned
 * or a time that contradicts them - never a time half an hour off.
 */

import { config } from './config.ts';
import { edged } from './word-edge.ts';

export type TimeAsked = {
  /** They asked for it as soon as possible, so no time should be filed. */
  readonly nowPlease: boolean;
  /** Hours of the clock their words allow, 0-23. */
  readonly hours: ReadonlySet<number>;
  /** They gave a rough sense of when, without pinning an hour. */
  readonly vague: boolean;
  /** They said nothing about when at all. */
  readonly silent: boolean;
  /**
   * They named a time this base will not guess at. "Half five" is half past
   * four to some people and half past five to others, and the two are an hour
   * apart on somebody's doorstep - so it is neither read nor treated as
   * silence. The agent is sent back to ask.
   */
  readonly unresolved: boolean;
};

/**
 * Parts of the day, at their widest, as spans of the 24-hour clock.
 *
 * CHINESE SITS OUTSIDE THE WORD BOUNDARY, and it is in a list of its own for
 * that reason. A word boundary is defined against the English alphabet, so
 * one written inside the bounded group matches nothing, for ever, and never
 * says so - the mistake `services.ts` documents at length, and which was made
 * again here on the first draft of this file. Chinese needs no boundary: it
 * is written without spaces.
 */
const PARTS: ReadonlyArray<readonly [RegExp, RegExp | null, number, number]> = [
  // Morning starts early here: a five o'clock grocery run before work is
  // ordinary, not an error.
  [edged('morning|mornin|ma[ñn]ana|manh[ãa]|manha'), /早上|上午|早晨/, 5, 11],
  [edged('midday|mid-?day|noon|lunch\\s*time|mediod[íi]a|meio-?dia'), /中午/, 11, 14],
  [edged('afternoon|arvo|tarde'), /下午/, 12, 17],
  [edged('evening|evenin|to-?night|noche|noite'), /晚上|傍晚|今晚/, 16, 23],
  [edged('night|midnight|madrugada'), /深夜|半夜/, 18, 23],
];

/** As soon as you can, in all four languages. */
const NOW =
  new RegExp(
    `${edged("now|right\\s*now|asap|as\\s*soon\\s*as\\s*(?:possible|you\\s*can|it'?s?\\s*packed)|straight\\s*away|immediately|whenever|any\\s*time|anytime|soon(?:est)?|ahora|cuanto\\s*antes|agora|j[áa]").source}|马上|现在|尽快|随时`,
    'iu',
  );

/**
 * A rough sense of when, with no hour in it.
 *
 * These are the ones the instructions explicitly tell the agent to turn into
 * a clock time and keep their words beside - so they permit a working day
 * rather than nothing at all.
 */
const VAGUE =
  new RegExp(
    `${edged('after\\s*work|after\\s*my\\s*shift|knock\\s*off|when\\s*i\\s*(?:get|am)\\s*(?:home|back|in)|later(?:\\s*(?:today|on))?|sometime|some\\s*time|before\\s*(?:the\\s*)?(?:kids|children)|after\\s*school|m[áa]s\\s*tarde|depois|mais\\s*tarde|despu[ée]s\\s*del?\\s*trabajo').source}|晚点|下班(?:以?后)?`,
    'iu',
  );

/** The hours a named part of the day covers, if any is named. */
function partsNamed(said: string): Set<number> {
  const hours = new Set<number>();
  for (const [latin, chinese, from, to] of PARTS) {
    if (!latin.test(said) && !(chinese && chinese.test(said))) continue;
    for (let h = from; h <= to; h += 1) hours.add(h);
  }
  return hours;
}

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12,
  una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8,
  nueve: 9, diez: 10, once: 11, doce: 12,
  duas: 2, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11,
};

/**
 * A NUMBER IS A QUANTITY FAR MORE OFTEN THAN IT IS AN HOUR, which is this
 * file's version of the carrot: "two tins of beans and a roti" names no time
 * at all, and reading the two as two o'clock would quietly permit an hour
 * nobody asked for. So a number counts as an hour only when something in the
 * sentence makes it one - a marker before it, am or pm after it, a colon in
 * the middle of it, or a part of the day it can be resolved into.
 */
const BEFORE = 'at|by|before|after|around|about|from|till?|until|for|a\\s*las?|para\\s*las?|[àa]s|pelas|half\\s*past|quarter\\s*(?:past|to|before)';

/**
 * "Half five" with no "past" in it. Half past four to some people and half
 * past five to others, which is an hour apart on somebody's doorstep.
 */
const HALF_BARE =
  /\bhalf\s+(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/iu;

export function timeAsked(words: string): TimeAsked {
  const said = String(words ?? '');
  const hours = new Set<number>();
  const parts = partsNamed(said);

  const add = (hour: number, marker: string): void => {
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return;
    const mark = marker.toLowerCase().replace(/[.\s]/gu, '');
    if (mark.startsWith('a')) { hours.add(hour % 12); return; }
    if (mark.startsWith('p')) { hours.add((hour % 12) + 12); return; }
    // No am or pm. If they also named a part of the day, that settles which
    // reading they meant and the other is not permitted - "5 in the evening"
    // is five in the evening, and filing five in the morning against it is
    // the exact fault this file exists for.
    const both = hour <= 12 ? [hour, (hour % 12) + 12] : [hour];
    const inside = both.filter((h) => parts.has(h));
    for (const h of parts.size > 0 ? inside : both) hours.add(h);
  };

  // 5:30, 17:00 - a colon makes it a time whatever sits around it.
  for (const hit of said.matchAll(/\b(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)?/giu)) {
    add(Number(hit[1]), hit[3] ?? '');
  }
  // 5pm, 5 p.m.
  for (const hit of said.matchAll(/\b(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)/giu)) {
    add(Number(hit[1]), hit[2] ?? '');
  }
  // five o'clock, 5 o'clock
  for (const hit of said.matchAll(/\b(\d{1,2}|[a-z]+)\s*o'?\s*clock\b/giu)) {
    const raw = hit[1] ?? '';
    add(/^\d+$/u.test(raw) ? Number(raw) : (NUMBER_WORDS[raw.toLowerCase()] ?? -1), '');
  }
  // 5点 - Chinese marks the hour with a character rather than a word.
  for (const hit of said.matchAll(/(\d{1,2})\s*点/gu)) add(Number(hit[1]), '');
  // by 5, before six, a las cinco
  for (const hit of said.matchAll(
    new RegExp(`\\b(?:${BEFORE})\\s+(\\d{1,2}|[a-z]+)\\b`, 'giu'),
  )) {
    const raw = hit[1] ?? '';
    add(/^\d+$/u.test(raw) ? Number(raw) : (NUMBER_WORDS[raw.toLowerCase()] ?? -1), '');
  }
  // A number with a part of the day beside it: "five in the evening".
  if (parts.size > 0) {
    for (const hit of said.matchAll(/\b(\d{1,2}|[a-z]+)\b/giu)) {
      const raw = hit[1] ?? '';
      const hour = /^\d+$/u.test(raw) ? Number(raw) : (NUMBER_WORDS[raw.toLowerCase()] ?? -1);
      if (hour >= 0) add(hour, '');
    }
  }

  // A part of the day on its own is an answer: "this evening" permits the
  // evening, whether or not an hour was named with it.
  for (const h of parts) hours.add(h);

  // "Half past five" is one time; bare "half five" is two, an hour apart.
  // Read only with the "past" in it, and flagged without.
  const unresolved = HALF_BARE.test(said) && !/\bhalf\s*past\b/iu.test(said);

  const nowPlease = NOW.test(said);
  const vague = VAGUE.test(said);
  return {
    nowPlease,
    hours,
    vague,
    unresolved,
    silent: hours.size === 0 && !nowPlease && !vague && !unresolved,
  };
}

/** The hour of a timestamp where the shop is, not where the server is. */
export function localHour(iso: string): number | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: config.store.timezone,
      hour: 'numeric',
      hour12: false,
    }).format(at),
  );
  return Number.isInteger(hour) ? hour % 24 : null;
}

/** The band a vague answer permits: a working day, and not the small hours. */
const VAGUE_FROM = 7;
const VAGUE_TO = 21;

/**
 * Why a filed time is not one the customer asked for, or empty when it is.
 *
 * The answer is the sentence the agent reads back mid-order, so it says what
 * to DO rather than what went wrong. "Ask them" is the only useful
 * instruction in any of these.
 */
export function unaskedTime(iso: string, words: string): string {
  if (!iso) return '';
  const asked = timeAsked(words);
  const hour = localHour(iso);
  if (hour === null) return '';

  if (asked.unresolved && asked.hours.size === 0) {
    return (
      'They said "half" an hour, which is half past the hour before to some people here ' +
      'and half past that one to others — an hour apart on their doorstep. Ask them which ' +
      'they meant, and file it only once they have said.'
    );
  }

  if (asked.silent) {
    return (
      'Nobody asked for a delivery time, so do not file one. Leave deliver_at out and ' +
      'the order goes as soon as it is packed, which is what they are expecting. If you ' +
      'think they want it held, ask them.'
    );
  }

  if (asked.hours.size > 0) {
    // An hour either side counts: "before six" and half past five are the same
    // arrangement, and refusing that would cost an order over nothing.
    const near = new Set<number>();
    for (const h of asked.hours) {
      near.add(h);
      near.add((h + 23) % 24);
      near.add((h + 1) % 24);
    }
    if (near.has(hour)) return '';

    const allowed = [...asked.hours].sort((a, b) => a - b).map((h) => `${h}:00`);
    return (
      `deliver_at is ${hour}:00, which is not a time they asked for — their own words ` +
      `allow ${allowed.slice(0, 6).join(', ')}${allowed.length > 6 ? ' and others' : ''}. ` +
      'A bare hour is half a time: ask which they meant in four words — "5 in the ' +
      'evening?" — and file it only once they have answered.'
    );
  }

  if (asked.vague) {
    if (hour >= VAGUE_FROM && hour <= VAGUE_TO) return '';
    return (
      `They gave a rough time rather than an hour, and ${hour}:00 is outside the day. ` +
      'Ask them for the hour, and keep their own words in deliver_note.'
    );
  }

  // Nothing left but "as soon as possible".
  return (
    `They asked for it as soon as possible, so ${hour}:00 is not what they said. Leave ` +
    'deliver_at out, or ask them plainly whether they would rather it was held.'
  );
}
