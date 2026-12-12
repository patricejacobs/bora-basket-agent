/**
 * Going back to the people the base had to turn away.
 *
 * A customer who asks for a car when nobody is on the road is told no. That
 * much is honest and unavoidable. What was not honest was what came next:
 *
 *   "Message me when you are ready and I will check again straight away."
 *
 * He WAS ready. He had given the base his pickup, his destination, how many
 * of them there were and that they had no luggage, and the base had written
 * every word of it down. The only party not ready was the base — and the
 * sentence put the next move on him, so the booking it was holding would sit
 * there until he thought to ask again. Most people do not ask twice.
 *
 * So the waiting is recorded where it belongs. When an associate comes on
 * duty, the base goes back to whoever it turned away, with what they asked
 * for read back to them and one tap to go ahead.
 *
 * Two rules decide who hears about it, and they differ by service because
 * the jobs differ:
 *
 *   a delivery or a parcel QUEUES. One associate on the road can take Ann's
 *   order and three more behind it, which is how the base has always worked,
 *   so everybody waiting for one is told.
 *
 *   a ride does NOT queue. Four people standing at Kitty need a car now, and
 *   telling two passengers there is a car when there is one is the same lie
 *   told twice. So taxis are told oldest first, one per associate arriving.
 */
import { config, money } from './config.ts';
import * as repo from './db/repo.ts';
import { t, type Language } from './language.ts';
import { languageFor } from './services.ts';
import { deliver } from './channels/whatsapp-send.ts';
import { taxiFare, priceableEnd } from './taxi.ts';
import { fareButtonRow } from './place-picker.ts';
import type { OutboundMessage } from './channels/types.ts';

const nl = String.fromCharCode(10);

/** The two answers to "somebody is on the road now". */
export const WAIT_GO = 'wait:go';
export const WAIT_NO = 'wait:no';

export function isWaitingId(id: string): boolean {
  const said = String(id ?? '').trim();
  return said === WAIT_GO || said === WAIT_NO;
}

/**
 * Records somebody turned away, and gives back the words to tell them.
 *
 * One function for both paths into a refusal — the agent's tools and the
 * shop's own checkout gate — because a customer refused at the gate was
 * getting a generic "something went wrong" while a customer refused through
 * the agent got an explanation. Same fact, two answers, and the gate's was
 * the worse one.
 */
export function recordTurnedAway(
  phone: string,
  service: string,
  summary: string,
  payload = '',
): void {
  if (config.waitingListMinutes <= 0) return;
  repo.noteWaiting(phone, service, summary, payload);
}

/** What the base says when there is nobody out. Held basket included. */
export function nobodyOutMessage(lang: Language, held: string): OutboundMessage {
  return {
    kind: 'text',
    text: [
      t('nobody_out', lang),
      ...(held ? [t('nobody_out_held', lang, { what: held })] : []),
      '',
      // Only promised when the base can keep it. With the list switched off
      // there is nothing coming, and saying otherwise is the original fault
      // wearing better clothes.
      config.waitingListMinutes > 0 ? t('nobody_out_back', lang) : t('wait_dropped', lang),
    ].join(nl),
  };
}

/**
 * The two ends a refused ride was written down with.
 *
 * `book_taxi` keeps them in the row's payload precisely so this moment can
 * rebuild the trip. A row written by an older version has none, and says so
 * by coming back null rather than by guessing.
 */
function endsOf(row: repo.WaitingCustomer): { from: string; to: string } | null {
  if (!row.payload) return null;
  try {
    const read = JSON.parse(row.payload) as { from?: string; to?: string };
    const from = String(read.from ?? '').trim();
    const to = String(read.to ?? '').trim();
    return from && to ? { from, to } : null;
  } catch {
    return null;
  }
}

/**
 * A RIDE'S callback, which carries the fare and the three answers to it.
 *
 * REPORTED FROM THE LIVE BASE. A passenger was asked "there is a car on the
 * road now — Kitty to Diamond, still on?" with Yes and Not now; he tapped
 * Yes, and only then was shown $1,800 with Book it, Change destination and
 * Cancel. Two messages and two taps to answer one question — and the first
 * question cannot honestly be answered without the price that is in the
 * second. "Still on?" at an unknown figure is not a thing anybody can agree
 * to.
 *
 * So the fare comes with the news. `Book it` is the yes, `Cancel` is the no,
 * and `Change destination` is the answer the two-button version had no room
 * for at all - which is the commonest one, because somebody who balks at a
 * figure usually wants a different destination rather than no taxi.
 *
 * IT WRITES DOWN WHAT THE TAP WILL NEED, and that is not a side effect to be
 * tidied away - it is the whole difference between a message and a gate. The
 * tap on `Book it` goes to `book_taxi`, which reads the service, the two ends
 * and - crucially - whether this passenger has SEEN this fare. Show a figure
 * without recording it and the tap puts the same figure up a second time,
 * which is the exact long-windedness this was written to remove, reappearing
 * at the other end.
 *
 * Null where the trip cannot be rebuilt or cannot be priced into a sentence,
 * which leaves the old two-button form to do what it has always done.
 */
function rideBackMessage(
  row: repo.WaitingCustomer,
  lang: Language,
): OutboundMessage | null {
  const ends = endsOf(row);
  if (!ends) return null;

  // NOT OVER THE TOP OF SOMETHING ELSE THEY ARE DOING.
  //
  // This writes the service and both ends down, and `setService` forgets the
  // positions on a real change - deliberately, because "what they were doing
  // before does not furnish what they are doing now". That rule is right when
  // a customer changes service themselves and wrong here: this message is the
  // SHOP's, sent hours later, and it must not reach into a conversation
  // already under way. A half-built parcel would be wiped by a taxi callback
  // about a trip its owner asked for before lunch.
  //
  // Those get the old two-button form instead, which writes nothing and asks
  // whether the ride is still on - and the tap switches the service then, as
  // it always has, with the customer's own say-so in front of it.
  const busy =
    (repo.getService(row.phone) ?? '') !== '' && repo.getService(row.phone) !== 'taxi';
  const basket = repo.getCart(row.phone).itemCount > 0;
  const half = repo.getParcelDraft(row.phone);
  const parcelStarted =
    half.pickup !== null || half.destination !== null || (half.contents ?? '') !== '';
  if (busy || basket || parcelStarted) return null;

  // THROUGH THE SAME CALLS THAT PRICE THE BOOKING. `priceableEnd` decides
  // where an end is priced from and `taxiFare` turns two of those into a
  // figure; `book_taxi` uses both. A second way of pricing this trip would be
  // two figures at one gate, and the passenger is about to agree to one of
  // them with a tap.
  const from = priceableEnd(ends.from, null);
  const to = priceableEnd(ends.to, null);
  const quoted = taxiFare(from.place, to.place);

  const lines = [
    t('wait_taxi_trip', lang, { from: ends.from, to: ends.to, nl }),
    quoted
      ? from.fromPin
        ? t('taxi_fare_from', lang, { fare: money(quoted.fee), place: from.place })
        : t('taxi_fare_quoted', lang, { fare: money(quoted.fee) })
      : // A TRIP THE TARIFF CANNOT PLACE still gets the news and the three
        // answers. It has no figure and says so, rather than inventing one or
        // going quiet - which is what every taxi did before the tariff
        // priced rides at all.
        t('wait_taxi_no_fare', lang),
  ];

  // THE SERVICE AND BOTH ENDS, so the tap has a trip to book. They were kept
  // out of the picks on purpose when the ride was refused - "a refused ride
  // must not supply a pickup for an unrelated one" - and this is the moment
  // that reason expires: the passenger is being shown this trip and nothing
  // else.
  repo.setService(row.phone, 'taxi');
  repo.setTaxiPick(row.phone, 'from', ends.from);
  repo.setTaxiPick(row.phone, 'to', ends.to);
  // AND THE FIGURE, AS SEEN. See the paragraph above about gates.
  if (quoted) repo.setTaxiFareShown(row.phone, quoted.fee);

  return { kind: 'buttons', text: lines.join(nl), buttons: fareButtonRow(lang) };
}

/** The message that goes back when somebody comes on duty. */
export function callbackMessage(row: repo.WaitingCustomer, lang: Language): OutboundMessage {
  const taxi = row.service === 'taxi';
  const parcel = row.service === 'parcel';

  // A RIDE DOES NOT QUEUE AND A RIDE HAS A FARE, which is why only this one
  // changed. A delivery or a parcel had its charge agreed at the checkout
  // gate before it was ever refused, so "somebody is on the road now, 2
  // chicken curry, $500 delivery — shall I place it?" has nothing missing
  // from it. A ride's figure was never quoted at all: there was no car to
  // quote one for.
  if (taxi) {
    const ride = rideBackMessage(row, lang);
    if (ride) return ride;
  }

  return {
    kind: 'buttons',
    text: t(taxi ? 'wait_taxi' : parcel ? 'wait_parcel' : 'wait_order', lang, {
      what: row.summary,
      nl,
    }),
    buttons: [
      {
        id: WAIT_GO,
        title: t(taxi ? 'wait_go_taxi' : parcel ? 'wait_go_parcel' : 'wait_go_order', lang),
      },
      { id: WAIT_NO, title: t('wait_no', lang) },
    ],
  };
}

/**
 * One pass, run when an associate comes on duty.
 *
 * Returns the phones told, for the caller to log. Stale rows are dropped on
 * the way through rather than by a sweep of their own: this is the only
 * moment the list is read, so it is the only moment it needs tidying.
 */
export async function tellWhoeverIsWaiting(): Promise<string[]> {
  const window = config.waitingListMinutes;
  if (window <= 0) return [];

  repo.dropStaleWaiting(window);
  const waiting = repo.waitingList(window);
  if (waiting.length === 0) return [];

  // One car, one passenger. The rest of the list keeps its place.
  let ridesToGive = 1;
  const told: string[] = [];

  for (const row of waiting) {
    if (row.service === 'taxi') {
      if (ridesToGive <= 0) continue;
      ridesToGive -= 1;
    }

    repo.markWaitingTold(row.phone);
    try {
      await deliver(row.phone, [callbackMessage(row, languageFor(row.phone))]);
      told.push(row.phone);
    } catch (err) {
      console.error(`[waiting] could not go back to ${row.phone}:`, err);
    }
  }

  if (told.length > 0) console.log(`[waiting] went back to ${told.length} customer(s)`);
  return told;
}

/**
 * The next passenger in line, after one declines or goes unanswered.
 *
 * A slot given up must not be wasted: it is the only car there is, and the
 * person behind them has been waiting longer than anybody else left.
 */
export async function offerTheRideOn(after: string): Promise<string> {
  const window = config.waitingListMinutes;
  if (window <= 0) return '';
  if (!repo.anyoneOnDuty()) return '';

  const next = repo.waitingList(window).find((row) => row.service === 'taxi' && row.phone !== after);
  if (!next) return '';

  repo.markWaitingTold(next.phone);
  try {
    await deliver(next.phone, [callbackMessage(next, languageFor(next.phone))]);
    return next.phone;
  } catch (err) {
    console.error(`[waiting] could not pass the ride to ${next.phone}:`, err);
    return '';
  }
}
