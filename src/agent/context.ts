import { config, greetingForTheHour, money } from '../config.ts';
import { LANGUAGE_NAME } from '../language.ts';
import { languageFor } from '../services.ts';
import * as repo from '../db/repo.ts';
import { serviceContextLine, SERVICES, type Service } from '../services.ts';
import { shopStatus } from '../hours.ts';

export { shopStatus, hoursStatus, type ShopStatus } from '../hours.ts';

const isService = (v: string): v is Service => (SERVICES as readonly string[]).includes(v);
import { checkRange, formatDistance } from '../location.ts';
import { CUSTOMER_STATUS } from '../order-status.ts';
import { fareBetween } from '../zones.ts';

/**
 * Per-conversation context: what time it is locally, and who this customer is.
 *
 * This is deliberately NOT part of the system prompt. The system prompt is the
 * cached prefix, and a clock in it would invalidate the cache on every single
 * message — slower and more expensive on every turn. It goes in the messages
 * array instead, where it costs nothing to vary.
 */
export const CONTEXT_MARKER = '[Shop context';

/**
 * The clock, refreshed on every turn.
 *
 * A conversation can run for hours, and a time fixed at the first message drifts
 * — "we close in 40 minutes" is wrong an hour later, and "tomorrow" changes
 * meaning at midnight. Kept separate from the customer details below, which do
 * not change mid-conversation and would nag if repeated every turn.
 */
export function buildTimeContext(): string {
  const lines = [
    `${CONTEXT_MARKER} — the customer cannot see this]`,
    `Local time: ${localTime()} — ${partOfDay()}.`,
  ];
  // Nobody on the road. First, and before the hours, because it is the one
  // thing that stops an order being worth taking: the shop can be wide open
  // and still have no way to get anything to anybody.
  if (!repo.anyoneOnDuty()) {
    lines.push(
      // THE SHOP'S OWN WORDING, given word for word and not paraphrased. It
      // says the three things that matter in one breath — nothing can come
      // now, pick anyway, the shop comes back — and it never asks the
      // customer to do the waiting.
      'NO DELIVERY ASSOCIATE IS ON DUTY — nothing can be delivered right now, and you must not place an order. Tell them, in these words exactly: "One thing to know: there\'s nobody out on deliveries, so I can\'t get an order to you right now. Pick what you want and I\'ll hold the list and I\'ll come straight back as soon as someone is available." Translate it where they are not reading English, and otherwise do not reword it. ' +
        // AFTER THE FOOD, NEVER BEFORE IT. It used to be told to say this
        // before they started shopping, which put a cold caveat between a
        // greeting and a menu — measured on a QR scan, where it was the
        // second line a brand-new customer ever read.
        'WHERE TO PUT IT: after you have shown them what there is, never as your opening remark and never between a welcome and a menu. They must know before they ORDER, not before they LOOK. Do not say when, because you do not know. If they have already shopped, do not place it — say the same thing and offer to hold the list, which park_cart does.',
    );
  }

  const status = shopStatus();
  if (status.state === 'closed') {
    // Framed around deliveries, not shutters. "We're closed" reads as go away,
    // and the shop loses an order it could perfectly well have filled at eight;
    // "deliveries start at 8" is the same fact and keeps the customer shopping.
    const next = status.opensAt ? `start at ${status.opensAt}` : 'have not started yet';
    const opening =
      status.phase === 'before'
        ? `Deliveries ${next}.`
        : status.phase === 'after'
          ? `Deliveries have finished for today — they ${next}.`
          : `No deliveries today — they ${next}.`;
    lines.push(
      `${opening} Take the order as normal and tell them it goes out from then. Say it that way round: talk about when deliveries run, never about the shop being shut, and never turn them away.`,
    );
  } else if (status.state === 'open' && status.closesInMinutes !== null && status.closesInMinutes <= 60) {
    lines.push(
      `The shop closes in about ${status.closesInMinutes} minutes — mention it if they are still browsing.`,
    );
  }
  // 'unknown' deliberately says nothing. Silence is recoverable; telling someone
  // the shop is shut when it is open is not.
  return lines.join('\n');
}

/** The clock, the chosen service and anything parked — every turn after the first. */
/**
 * The language this customer has been writing in, when it is not English.
 *
 * The agent already matches a customer's language on its own. This exists so
 * it keeps doing so after a short reply - somebody who has been writing
 * Portuguese and then sends "ok" should not be answered in English - and so
 * the model agrees with the fixed messages, which come from the same stored
 * language.
 */
function languageLine(phone: string): string | null {
  const lang = languageFor(phone);
  if (lang === 'en') return null;
  const name = LANGUAGE_NAME[lang];
  return `This customer writes in ${name}. Reply in ${name} unless they switch.`;
}

export function buildTurnContext(phone: string): string {
  return [
    buildTimeContext(),
    languageLine(phone),
    serviceLine(phone),
    detailsLine(phone),
    parkedLine(phone),
    taxiLine(phone),
    openJobsLine(phone),
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * The ends of a taxi the passenger has already chosen.
 *
 * The same failure as openJobsLine below, and worth spelling out separately
 * because it bit harder. The place picker answers its own taps: a passenger
 * choosing Meadow Bank off a list, then being asked for the exact spot, has
 * had three or four exchanges with the SHOP and none of them with the agent.
 * Those turns never reach saveHistory, because they never reach the agent.
 *
 * So the moment anything hands over — a typed address, a question, an "ok" —
 * the agent picks up a conversation whose first half it has no record of. It
 * asked where they were going when they had said so two taps earlier, and
 * answered as though the booking had just begun. From its own account it
 * had.
 *
 * The account is corrected here, every turn, from what the shop actually has
 * on file.
 */
function taxiLine(phone: string): string | null {
  if (repo.getService(phone) !== 'taxi') return null;

  /**
   * Nobody on duty is not the end of a taxi conversation any more.
   *
   * The time context says NO DELIVERY ASSOCIATE IS ON DUTY and tells the
   * agent to say so before anything else. That is right for a basket and was
   * wrong here: a car booked to Corriverton an hour ago is about to be
   * standing there empty, and since no associate works past Mahaicony, that
   * returning car is the only one a passenger in Berbice can be offered.
   *
   * Driving it on WhatsApp proved the point — the agent answered "there is
   * nobody out on the road at the moment", never called book_taxi, and the
   * offer inside book_taxi never ran. So this says to call the tool anyway.
   * No figure and no time is handed to the model: the base says those
   * itself, in its own words, and book_taxi still refuses to book.
   */
  const dutyNote = repo.anyoneOnDuty()
    ? ''
    : 'For a taxi, nobody on duty means no CHAUFFEUR is out and no car can be sent — not that nothing can be delivered.' +
      ' Do NOT announce that and stop there: once you have both ends, call book_taxi anyway. A car may already be going' +
      " their way on somebody else's trip, and if one is, the base tells them where it is due and when and asks whether" +
      ' to hold it. Say nothing about a time or a place yourself.';

  const withNote = (rest: string | null): string | null => {
    const said = [dutyNote, rest ?? ''].filter(Boolean).join(' ');
    return said === '' ? null : said;
  };

  const live = repo.liveTaxi(phone);
  if (live) {
    return withNote(`${live.orderNo} is already booked: ${live.pickup?.address || 'their pickup'} to ${live.address || 'their destination'}${live.quotedFare > 0 ? `, ${money(live.quotedFare)}` : ''}. If they name somewhere else they are CHANGING that trip, not booking another — call change_destination if it is where they are GOING, or change_pickup if it is where they are STANDING. Both re-price the trip and tell the driver. Read which end they mean from their words; if the words do not say, ask which. Never start a second booking unless they plainly ask for one.`);
  }

  const { from, to } = repo.taxiPicks(phone);
  if (!from && !to) return withNote(null);

  const fare = from && to ? fareBetween(from, to) : null;
  const settled = [from ? `pickup *${from}*` : null, to ? `destination *${to}*` : null]
    .filter(Boolean)
    .join(', ');

  return withNote([
    `This taxi already has its ${settled}, chosen off the place picker — treat that as said and do not ask for it again.`,
    from && to
      ? fare
        ? `The tariff prices the trip at ${money(fare.fee)}; book_taxi quotes it properly.`
        : 'The tariff cannot price that pair, so the driver agrees the fare.'
      : `Still needed: the ${from ? 'destination' : 'pickup'}.`,
  ].join(' '));
}

/**
 * What of theirs is still running, said on every turn.
 *
 * The agent never sees a status update. Everything after an order is placed —
 * confirmed, on the way, the receipt, the rating — is sent to the customer by
 * the shop and does not pass through the conversation, so the last thing the
 * agent knows about a job is its own sentence saying it had been booked.
 *
 * Asked for another car, it would say the trip it booked an hour ago was
 * still running, because as far as it could see that was the last thing that
 * had happened. It was not contradicting the customer out of stubbornness; it
 * was answering from the only account it had.
 *
 * So the account is corrected here, every turn, from the orders themselves —
 * including the empty case, which is the one that matters: silence would
 * leave the agent's own stale sentence as the most recent thing it knew.
 */
function openJobsLine(phone: string): string | null {
  const recent = repo.recentOrders(phone, 5);
  if (recent.length === 0) return null;

  const done = new Set(['delivered', 'cancelled', 'returned']);
  const open = recent.filter((o) => !done.has(o.status));

  if (open.length === 0) {
    return 'Nothing of theirs is still running — every job they have is finished, cancelled or came back. Never tell them an old one is still live, and never refuse a new one on account of it.';
  }

  const described = open
    .map((o) => `${o.orderNo} (${CUSTOMER_STATUS[o.status as repo.OrderStatus] ?? o.status})`)
    .join('; ');
  return `Still running for them: ${described}. Anything else they have is finished.`;
}

/**
 * Carts the customer set aside earlier.
 *
 * On every turn, because the moment to offer one back is unpredictable — they
 * may say "and what about my groceries?" twenty messages into a food order, and
 * an agent that has forgotten the list exists will tell them it is gone.
 */
function detailsLine(phone: string): string | null {
  const held = repo.basketDetails(phone);
  const said = [
    held.kitchenNote && `kitchen note "${held.kitchenNote}"`,
    (held.deliverNote || held.deliverAt) && `wanted "${held.deliverNote || held.deliverAt}"`,
    held.recipientName && `to be received by ${held.recipientName}`,
    held.useReward && 'points to be used',
  ].filter(Boolean);
  if (said.length === 0) return null;
  return `Written down against this basket: ${said.join('; ')}. It goes on the order by itself. A new kitchen note replaces this one, so include what still stands.`;
}

function parkedLine(phone: string): string | null {
  const parked = repo.listParkedCarts(phone);
  if (parked.length === 0) return null;

  const described = parked
    .map((p) => `${p.label} (${p.itemCount} item${p.itemCount === 1 ? '' : 's'})`)
    .join('; ');
  return `Set aside earlier, not lost: ${described}. Offer it back when it fits — resume_parked_cart brings it into the cart, and the cart must be empty first.`;
}

/**
 * The service the customer picked, restated on every turn.
 *
 * On every turn and not just the first: the choice is the one thing that must
 * not drift. Twenty messages into a parcel job, a model that has forgotten
 * which service it is in starts searching the grocery catalogue.
 */
function serviceLine(phone: string): string | null {
  const service = repo.getService(phone);
  if (!service || !isService(service)) return null;
  return serviceContextLine(service);
}

/**
 * The uplift point, where the customer has already said it.
 *
 * The parcel duty note tells the model to ask for the uplift point, and that
 * is right on a cold start and wrong the moment a sticker has named one.
 * Measured against the live model: a scan of /r/PARCEL/stabroek-market was
 * answered with "who it comes from, and who it goes to - start with the
 * sender?", asking for the one thing the scan had just said.
 *
 * Said BACK and not merely known. A place the shop is holding and has never
 * repeated is a place the customer cannot correct.
 */
function upliftLine(phone: string): string | null {
  if (repo.getService(phone) !== 'parcel') return null;
  const sender = repo.getParcelDraft(phone).sender;
  const address = sender.address;
  if (!address) return null;
  return (
    `The uplift point is ALREADY KNOWN: ${address}. They named it themselves, so ` +
    'do not ask for it again — read it back to them in your first sentence, so they ' +
    'can correct it if the shop has it wrong, and ask for where it is GOING instead. ' +
    'Call save_parcel_party with a new sender address only if they give a different one.' +
    // AND WHO IT IS FROM, where the code was printed at a business.
    //
    // Writing the name down is not enough on its own: `sender_name` being
    // filled stops `create_parcel_job` refusing, and does nothing about the
    // model asking. The uplift point needed this same line for the same
    // reason, and the measurement is written above it.
    //
    // READ BACK, like the place. A business the shop has assumed and never
    // repeated is a business the customer cannot correct — and it IS an
    // assumption: the sticker says where the parcel is, and whose it is
    // follows from that only because somebody printed the code at their gate.
    (sender.name
      ? ` The sender is ALREADY KNOWN too: ${sender.name}` +
        (sender.phone ? ` on +${sender.phone}` : '') +
        ', written against the place the code is printed at. Read the name back with ' +
        'the place and do not ask who it is from. ' +
        // AND WHAT IS STILL MISSING, in the same breath, because the two
        // states lead to different first questions. The shop knows somebody
        // to ring at a few of its own stickers and nobody at the rest, and a
        // line that says only what is known leaves the model to guess which
        // of those it is in.
        (sender.phone
          ? 'Do not ask for a number to ring at the pickup either — the shop has that too. ' +
            'Ask what is in the parcel and where it is going.'
          : 'A number to ring at the pickup is still missing, so ask for that.') +
        ' Call save_parcel_party with a new sender name or number if they say it is ' +
        'somebody else sending it.'
      : '')
  );
}

export function buildConversationContext(phone: string): string {
  const lines: string[] = [buildTimeContext()];
  const service = serviceLine(phone);
  if (service) lines.push(service);
  const uplift = upliftLine(phone);
  if (uplift) lines.push(uplift);
  const parked = parkedLine(phone);
  if (parked) lines.push(parked);
  const details = detailsLine(phone);
  if (details) lines.push(details);

  const customer = repo.getCustomer(phone);
  const orders = repo.recentOrders(phone, 1);
  const last = orders[0];

  // A pin with no name and no orders still counts as knowing them: someone who
  // shared their location last week and never finished should not be asked for
  // it again from scratch.
  // Whether this conversation has already been going. The shop answers the
  // place picker itself and writes those turns into the account, so "already
  // going" means exactly that: words have passed between them, whoever did
  // the answering.
  const underway = repo.loadHistory(phone).history.length > 0;

  if (!customer.name && !customer.location && !last) {
    lines.push(
      underway
        ? 'This is a new customer with no order history. They have already been talking to the shop, so do not introduce it again.'
        : 'This is a new customer with no order history. Introduce the shop briefly.',
    );
    lines.push(
      'They have shared no location pin. Every delivery needs one — call request_location as soon as they start ordering, and keep shopping going in the meantime.',
    );
    return lines.join('\n');
  }

  // The greeting is spent once, and only at the start.
  //
  // It used to say "greet them by first name once" on every turn, and the
  // once was never spent, because the picker's turns did not reach the agent
  // and its history came up empty. Six taps into a booking it said good
  // evening and introduced itself. The instruction is now withdrawn outright
  // when the conversation is under way, rather than relying on the agent to
  // notice; sanitizeGreeting in run.ts catches it if it greets anyway.
  if (customer.name) {
    lines.push(
      underway
        ? `Customer: ${customer.name}. This conversation is already under way: do NOT greet them, do not say good morning or good evening, and do not introduce the shop. Carry straight on.`
        : `Customer: ${customer.name}. Greet them by first name once.`,
    );
  }

  // The pin, not the typed address, is what the delivery goes to — so it is
  // what gets read back for confirmation. Said in words, never in coordinates.
  if (customer.location) {
    const where = customer.location.label
      ? `the pin they shared at ${customer.location.label}`
      : 'the pin they shared before';
    lines.push(
      `Location pin on file: ${where}. Do not ask for a new one unless they say they are somewhere else — just check it is still the right place before ordering.`,
    );
    // Said up front rather than left for checkout to discover. The alternative
    // is letting someone fill a cart the shop was never going to deliver.
    const range = checkRange(customer.location, config.store.serviceArea);
    if (range.state === 'outside') {
      lines.push(
        `That pin is ${formatDistance(range.distanceKm)} from the shop, outside the ${range.radiusKm} km delivery area, so no order can be placed to it. Say so early and warmly, and tell them staff will confirm whether a delivery associate can reach them.`,
      );
    }
  } else {
    lines.push(
      'No location pin on file. They will need to share one before an order can be placed — use request_location once they start ordering.',
    );
  }

  if (customer.address) {
    lines.push(`Doorstep notes on file: ${customer.address}. Do not ask for them again.`);
  }

  if (last) {
    const items = last.items.map((i) => `${i.qty} x ${i.name}`).join(', ');
    lines.push(
      `Last order ${last.orderNo} (${relativeDay(last.placedAt)}): ${items} — ${money(last.total)}.`,
    );
    lines.push(
      'If they seem to want a routine shop, offer to repeat that order rather than starting from scratch.',
    );
  }

  return lines.join('\n');
}

function formatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: config.store.timezone });
}

function localTime(): string {
  return formatter({
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date());
}

/**
 * Which greeting the hour calls for, stated outright.
 *
 * The local time alone leaves the model to do the arithmetic, and "8:15 pm"
 * occasionally came back as "Good afternoon". Naming it removes the guess.
 */
function partOfDay(): string {
  // ONE SET OF BOUNDARIES, shared with the base's own greeting to a
  // restaurant. Two copies of noon and five o'clock would drift, and the day
  // they drifted a kitchen would be wished good afternoon at ten past five by
  // one half of this shop and good evening by the other.
  const greeting = greetingForTheHour();
  return greeting ? `greet with "${greeting}"` : 'greet without naming the time of day';
}

/** "yesterday", "3 days ago", "on 14 August" — how a person would say it. */
function relativeDay(iso: string): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return 'previously';

  const days = Math.floor((Date.now() - then.getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  return `on ${formatter({ day: 'numeric', month: 'long' }).format(then)}`;
}
