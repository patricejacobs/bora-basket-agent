/**
 * What the base knows about how it works, and the one place it is written.
 *
 * The agent already had a tool for every live fact - a price, a street, an
 * order, a balance - and a long set of instructions about manner. It had
 * nothing for the questions in between: "can I pay by card", "what is the
 * code for", "do points work on a parcel". Those were answered from whatever
 * it could piece together, which is how a shop ends up giving two customers
 * two answers.
 *
 * A FILE A PERSON CAN EDIT, and not more instructions. The prompt is sent
 * with every message and is already long, and a rule about waiting charges is
 * no use to somebody buying rice. Here the agent sees the list of questions
 * and fetches the one answer it needs.
 *
 * CHOSEN FROM A LIST, NOT SEARCHED FOR. Customers write in four languages and
 * in Creole, and a word search would need every synonym in all of them. The
 * model already understands the question; it only has to pick which one it is.
 *
 * NO FIGURE IS WRITTEN IN THE FILE. The free-delivery line stood at $10,000 in
 * one settings file and $100,000 in the one that is live, on the day this was
 * written. So the file names the setting and the figure is read from it when
 * the question is asked.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config, money } from './config.ts';
import { PER_POINT, REWARD_POINTS, REWARD_VALUE } from './rewards.ts';
import { upliftFor, type ParcelSize } from './parcel-size.ts';
import { transcriptionAvailable } from './transcribe.ts';
import { deliverableStretches, stretches } from './zones.ts';

export type Entry = {
  id: string;
  /** The question, as a customer would put it. What the agent chooses by. */
  title: string;
  /** The setting that has to be on for this to be true, or ''. */
  onlyIf: string;
  /** May be told to a customer. */
  facts: string[];
  /** For the agent alone. */
  todo: string;
};

/** The choice that means none of the entries answers it. */
export const NOT_LISTED = 'not_listed';

const FILE = fileURLToPath(new URL('../data/knowledge.md', import.meta.url));

const count = (n: number): string => n.toLocaleString('en-GB');
const sizeAdds = (size: ParcelSize): string =>
  money(upliftFor(size) * config.currency.minorPerUnit);
const carOnly = (): string[] => {
  const delivered = deliverableStretches();
  return stretches().filter((s) => !delivered.includes(s));
};

/** Every `{{name}}` the file may use, read when asked and never kept. */
export const FIGURES: Record<string, () => string> = {
  hours: () => config.store.hours,
  payment: () => config.paymentMethods.join(' or '),
  delivery_regions: () => deliverableStretches().join(', '),
  car_only_regions: () => carOnly().join(', '),
  free_delivery_over: () => money(config.store.freeDeliveryOver),
  minimum_order: () => money(config.store.minOrderTotal),
  parcel_medium: () => sizeAdds('medium'),
  parcel_large: () => sizeAdds('large'),
  parcel_extra: () => sizeAdds('extra'),
  waiting_rate: () => money(config.taxi.waitPerMinute),
  waiting_from: () =>
    config.taxi.waitFreeMinutes > 0
      ? `after the first ${config.taxi.waitFreeMinutes} minutes`
      : 'from the first minute',
  per_point: () => money(PER_POINT),
  reward_points: () => count(REWARD_POINTS),
  reward_value: () => money(REWARD_VALUE),
  welcome_points: () => count(config.store.welcomePoints),
  voice_notes: () =>
    transcriptionAvailable()
      ? 'A voice note works too. The base reads back what it understood, so a mistake can be caught.'
      : 'Voice notes cannot be listened to at the moment, so the list has to be typed or photographed.',
};

/** Every `only if:` the file may use. */
export const CONDITIONS: Record<string, () => boolean> = {
  car_only_places: () => carOnly().length > 0,
  free_delivery: () => config.store.freeDeliveryOver > 0,
  minimum_order: () => config.store.minOrderTotal > 0,
  delivery_code: () => config.deliveryCode,
  waiting_charge: () => config.taxi.waitPerMinute > 0,
  welcome_points: () => config.store.welcomePoints > 0,
};

/** The blocks of the file. Everything above the first `## ` is for its editor. */
export function parseKnowledge(text: string): Entry[] {
  return text
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [first = '', ...lines] = block.split(/\r?\n/);
      const after = (key: string): string =>
        lines.find((l) => l.startsWith(`${key}:`))?.slice(key.length + 1).trim() ?? '';
      return {
        id: first.trim(),
        title: after('title'),
        onlyIf: after('only if'),
        facts: lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim()),
        todo: after('do'),
      };
    });
}

/**
 * What is wrong with an entry, in words, or nothing.
 *
 * The suite reads this over the whole file, and the base reads it at boot. A
 * slip in one block must cost that one answer and not the shop: this file is
 * meant to be edited by somebody who is not a programmer.
 */
export function faultsIn(entry: Entry): string[] {
  const faults: string[] = [];
  const words = [...entry.facts, entry.todo].join('\n');
  if (!/^[a-z0-9-]+$/.test(entry.id)) faults.push('the name must be small letters and dashes');
  if (!entry.title) faults.push('it has no title');
  if (entry.facts.length === 0) faults.push('it has no facts');
  if (entry.onlyIf && !CONDITIONS[entry.onlyIf]) faults.push(`no setting called "${entry.onlyIf}"`);
  for (const [, name = ''] of words.matchAll(/\{\{(.*?)\}\}/g)) {
    if (!FIGURES[name]) faults.push(`no figure called "${name}"`);
  }
  if (words.includes(config.currency.symbol)) faults.push('a price is typed in');
  return faults;
}

function load(): Entry[] {
  let text = '';
  try {
    text = fs.readFileSync(FILE, 'utf8');
  } catch (err) {
    console.error('[knowledge] could not read data/knowledge.md:', err);
    return [];
  }
  const seen = new Set<string>();
  return parseKnowledge(text).filter((entry) => {
    const faults = faultsIn(entry);
    if (seen.has(entry.id)) faults.push('the name is used twice');
    seen.add(entry.id);
    if (faults.length > 0) {
      console.warn(`[knowledge] "${entry.id}" left out: ${faults.join('; ')}`);
      return false;
    }
    return !entry.onlyIf || CONDITIONS[entry.onlyIf]!();
  });
}

/** Read once, so the tool's list is the same on every request and stays cached. */
const ENTRIES = load();

export function topics(): readonly Entry[] {
  return ENTRIES;
}

/** One answer with its live figures in it, or null when there is no such entry. */
export function lookUp(id: string): Entry | null {
  const entry = ENTRIES.find((e) => e.id === id);
  if (!entry) return null;
  const fill = (s: string): string => s.replace(/\{\{(.*?)\}\}/g, (_, name: string) => FIGURES[name]!());
  return { ...entry, facts: entry.facts.map(fill), todo: fill(entry.todo) };
}
