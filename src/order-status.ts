import { config } from './config.ts';
/**
 * Order lifecycle vocabulary, shared by the staff commands and the notifier.
 *
 * Lives in its own module because both sides need it and they already import
 * each other in one direction — putting it in either would make a cycle.
 */
import type { OrderStatus, OrderRecord } from './db/repo.ts';

/**
 * What a taxi's statuses are called, where a delivery's words do not fit.
 *
 * The same machine underneath: a passenger getting into a car is the same
 * transition as food leaving a counter, and the status is `on_the_way` for
 * both. Only the word a person reads changes, because "uplifted" is what you
 * do to a parcel and "delivered" is what happens to one.
 */
export const TAXI_LABEL: Partial<Record<OrderStatus, string>> = {
  on_the_way: 'passenger onboard',
  delivered: 'passenger arrived',
};

/** The label for an order, in the words its own kind uses. */
export function statusLabel(status: OrderStatus, kind = ''): string {
  return (kind === 'taxi' ? TAXI_LABEL[status] : undefined) ?? STATUS_LABEL[status];
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'new, not yet confirmed',
  confirmed: 'confirmed',
  ready: 'prepared, waiting for a delivery associate',
  on_the_way: 'on the way',
  delivered: 'delivered',
  cancelled: 'cancelled',
  // Not "to sender". Anything can come back now, and only a parcel has a
  // sender to come back to — a grocery goes onto the shelf it came off.
  returned: 'returned',
};

/**
 * What each status means to the customer, in the shop's voice.
 *
 * Separate from STATUS_LABEL, which is written for a dispatcher reading a queue.
 * "new, not yet confirmed" is the right words for staff and the wrong ones for
 * the person waiting on their groceries.
 */
export const CUSTOMER_STATUS: Record<OrderStatus, string> = {
  pending: 'received, waiting for the shop to confirm it',
  confirmed: 'confirmed and being prepared',
  ready: 'ready, waiting for the delivery associate to uplift it',
  on_the_way: 'out with the delivery associate',
  delivered: 'delivered',
  cancelled: 'cancelled',
  returned: 'came back undelivered',
};

/**
 * "just now", "about 2 hours ago", "yesterday" — how long since a timestamp.
 *
 * Given to the model as words rather than as an ISO string it has to subtract
 * from the clock. An order that is three hours old and one that is three days
 * old want different answers, and arithmetic is a poor place to be approximate.
 */
export function describeAge(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return 'at an unknown time';

  const minutes = Math.floor((Date.now() - then) / 60_000);
  if (minutes < 0) return 'just now';
  if (minutes < 5) return 'just now';
  if (minutes < 60) return `about ${minutes} minutes ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `about ${hours} hour${hours === 1 ? '' : 's'} ago`;

  const days = Math.floor(minutes / 1440);
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

/* ------------------------------------------------------- cancel reasons */

/**
 * Why an order was cancelled.
 *
 * "Cancelled" on its own tells the customer nothing and tells you less. A
 * kitchen that ran out of goat, a kitchen that is slammed, and an address
 * nobody can reach are three different problems — the first is a stock note,
 * the second is a capacity one, and the third is yours to fix. Recorded so the
 * pattern is visible later, and said to the customer in words that explain
 * rather than just apologise.
 */
export type CancelReason = {
  key: string;
  /** The typed command this reason corresponds to, e.g. "7 sold out". */
  title: (shortNo: string) => string;
  /** What the button reads, with no order number in it. */
  label: string;
  /** What a person might type instead of tapping. */
  match: RegExp;
  /** Who may give this reason. */
  audiences: Audience[];
  /** How it reads in the shop's own records. */
  internal: string;
  /** What the customer is told, as the end of "...cancelled: ___". */
  customer: string;
  /**
   * Whether to apologise. False where the customer asked for it — saying sorry
   * to somebody for doing what they requested reads as a machine that has not
   * understood, and devalues the apology everywhere it is deserved.
   */
  apologise: boolean;
};

export const CANCEL_REASONS: CancelReason[] = [
  {
    key: 'sold_out',
    apologise: true,
    title: (n) => `${n} sold out`,
    label: 'Sold out',
    match: /\b(sold\s*out|out\s*of\s*stock|ran\s*out|finished)\b/i,
    audiences: ['outlet', 'staff'],
    internal: 'Kitchen ran out',
    customer: 'the kitchen has run out of something on it',
  },
  {
    key: 'too_busy',
    apologise: true,
    title: (n) => `${n} too busy`,
    label: 'Too busy',
    match: /\b(too\s*busy|busy|slammed|backed\s*up)\b/i,
    audiences: ['outlet', 'staff'],
    internal: 'Kitchen too busy',
    customer: 'the kitchen is too backed up to take it right now',
  },
  {
    key: 'closing',
    apologise: true,
    title: (n) => `${n} closing`,
    label: 'Closing',
    match: /\b(closing|closed|shutting)\b/i,
    audiences: ['outlet', 'staff'],
    internal: 'Kitchen closing',
    customer: 'the kitchen is closing for the day',
  },
  {
    key: 'customer',
    apologise: false,
    title: (n) => `${n} cust changed`,
    label: 'Customer asked',
    match: /\b(customer|cust|changed\s*mind|they\s*cancelled)\b/i,
    audiences: ['staff'],
    internal: 'Customer changed their mind',
    customer: 'you asked us to',
  },
  {
    key: 'undeliverable',
    apologise: true,
    title: (n) => `${n} cant deliver`,
    label: "Can't deliver",
    match: /\b(can['\u2019]?t\s*deliver|cannot\s*deliver|no\s*(rider|driver|associate)|out\s*of\s*area|too\s*far)\b/i,
    audiences: ['staff'],
    internal: 'Could not be delivered',
    customer: 'we cannot get to that address at the moment',
  },
];

/** The reason named in a message, if any. */
export function findCancelReason(text: string): CancelReason | null {
  return CANCEL_REASONS.find((r) => r.match.test(text)) ?? null;
}

/**
 * The reasons offered as buttons.
 *
 * Three at most, because WhatsApp allows no more — so these are the common
 * ones and anything else is typed. The titles are valid commands, so a tap and
 * a typed reason go through one parser.
 */
export function cancelButtons(
  orderNo: string,
  audience: Audience,
): { id: string; title: string; command: string }[] {
  const n = String(Number(orderNo.replace(/[^0-9]/g, '')));
  return CANCEL_REASONS.filter((r) => r.audiences.includes(audience))
    // Reasons only this audience can give come first. Three slots fill quickly
    // with the shared ones, and staff would otherwise never be offered
    // "customer changed their mind" — the reason they use most.
    .sort((a, b) => a.audiences.length - b.audiences.length)
    .slice(0, 3)
    .map((r) => ({ id: `cancel_${r.key}_${n}`, title: r.label, command: r.title(n) }));
}

/**
 * How far along an order is. Cancelled sits outside the run: it is reachable
 * from anywhere and leads nowhere, so it has no place on the line.
 */
const PROGRESS: OrderStatus[] = ['pending', 'confirmed', 'ready', 'on_the_way', 'delivered'];

/**
 * Whether a move is allowed to happen at all.
 *
 * An order goes forward or it is cancelled. It never goes back.
 *
 * This is not theoretical tidiness. A tapped WhatsApp button does not
 * disappear once it has been used, so every message ever sent about an order
 * keeps working forever. Tapping Confirm on an order already cooked used to
 * drag it back to confirmed and answer "-> confirmed" as though that were
 * progress; tapping Ready after that dispatched a second associate for one
 * order, and two people rode out for one meal.
 *
 * Staying put is not a backward move - it is somebody tapping twice, which
 * deserves "already ready" rather than a refusal.
 */
export function isBackwards(from: OrderStatus, to: OrderStatus): boolean {
  // Both ends of the line. Neither sits on the progress ladder, and both are
  // reachable from wherever the order has got to.
  if (to === 'cancelled' || to === 'returned') return false;
  const was = PROGRESS.indexOf(from);
  const now = PROGRESS.indexOf(to);
  // A status off the line (cancelled) is terminal and handled before this.
  if (was === -1 || now === -1) return false;
  return now < was;
}

/** Words a dispatcher might actually type, mapped to a status. */
export const STATUS_WORDS: [RegExp, OrderStatus][] = [
  // First, because a parcel coming back is the one move that must not be read
  // as anything else. "No answer at the door" contains neither a delivery word
  // nor a cancellation word, but somebody typing it means exactly one thing.
  [
    // `nobody home` is still accepted: a card sent before the wording changed
    // is still sitting in somebody's chat, and its button never expires.
    /\b(nobody\s*(home|there)|no(body)?\s*(one\s*)?(there|in|answer)|wrong\s*code|bad\s*code|return(ed|ing)?(\s*to\s*sender)?|bring\s*it\s*back|took\s*it\s*back)\b/i,
    'returned',
  ],
  // "collected" and "picked up" mean a delivery associate has the food and is moving, which
  // is the same state as on the way for everyone downstream.
  [
    // "onboard" and "aboard" are the taxi's words for the same move: the
    // passenger is in the car. A driver taps a button marked that, so the
    // command behind it has to be a word the parser knows.
    /\b(on\s*the\s*way|otw|out\s*for\s*delivery|dispatched|sending|gone|uplift(ed)?|collected|picked\s*up|on\s*board|onboard|aboard)\b/i,
    'on_the_way',
  ],
  [/\b(delivered|done|complete[d]?|dropped)\b/i, 'delivered'],
  // Before 'confirmed', so a kitchen typing "food ready" is not read as
  // "ready to confirm" and the delivery associate is not sent to an empty counter.
  [/\b(ready|prepared|cooked|food\s*up)\b/i, 'ready'],
  [/\b(confirm(ed)?|accept(ed)?|packing|preparing)\b/i, 'confirmed'],
  [/\b(cancel(led)?|void)\b/i, 'cancelled'],
];

/**
 * The next sensible actions for an order, as tappable buttons.
 *
 * The titles are deliberately valid staff commands. Tapping a WhatsApp reply
 * button sends its title back as an ordinary message, so the same parser handles
 * a tap and a typed command with no special case — and the buttons still work in
 * the browser simulator.
 *
 * WhatsApp allows at most 3 buttons with 20-character titles.
 */
/**
 * Who is holding the phone. The same order offers different next steps to a
 * kitchen, a delivery associate and the shop, and showing a cook a "Delivered" button invites
 * an order being closed from behind a fryer.
 */
export type Audience = 'staff' | 'outlet' | 'driver';

/**
 * The typed command a tapped button stands for, or null if the id is not ours.
 *
 * Buttons carry their order in the id, which nobody sees, so the title is free
 * to be a plain word. Returning null for an unrecognised id matters as much as
 * the mapping: the agent builds its own buttons for customers, whose titles
 * are meaningful sentences the model must receive as written — reading those
 * taps as ids would feed it "option_1" instead of "Grocery shopping".
 */
export function commandFromButtonId(id: string): string | null {
  const paxCancel = /^paxcancel_(\d+)$/.exec(id);
  if (paxCancel) return `${paxCancel[1]} passenger cancelled`;

  const atPickupTap = /^atpickup_(\d+)$/.exec(id);
  if (atPickupTap) return `${atPickupTap[1]} at pickup`;

  // The verb each id stands for, where the id is not already the word. A
  // missing entry is not a syntax error, it is a button that does nothing:
  // the tap falls through to its TITLE, which carries no order number, and
  // the driver gets the help text instead of the thing they asked for.
  const VERB: Record<string, string> = {
    otw: 'on the way',
    nocode: 'no code',
    nobody: 'nobody there',
    badcode: 'wrong code',
    changedest: 'change destination',
    // Spelled out, so the translation is the command CHARACTER FOR
    // CHARACTER rather than merely something the parser also accepts. The
    // sweep in the suite compares the two as strings, and that is the point:
    // a loose match hides the next `changedest` until a driver finds it.
    wait: 'waiting',
    move: 'moving',
  };

  const simple =
    /^(confirm|ready|otw|delivered|cancel|handover|nocode|nobody|badcode|wait|move|changedest|take)_(\d+)$/.exec(
      id,
    );
  if (simple) {
    const key = simple[1] ?? '';
    return `${simple[2]} ${VERB[key] ?? key}`;
  }

  // A cancellation with a reason on it: the reason's own typed form, so a tap
  // and a typed reason still arrive at the same parser.
  const handed = /^xfer_(\d+)_(\d+)$/.exec(id);
  if (handed) return `${handed[1]} transfer ${handed[2]}`;

  const reasoned = /^cancel_([a-z_]+)_(\d+)$/.exec(id);
  if (reasoned) {
    const reason = CANCEL_REASONS.find((r) => r.key === reasoned[1]);
    return reason ? reason.title(reasoned[2] ?? '') : `${reasoned[2]} cancel`;
  }

  return null;
}

/**
 * The card for a trip as it stands right now, for the driver on it.
 *
 * A WhatsApp reply button is spent the moment it is tapped: the message it
 * came on keeps its words and loses its buttons. So a driver who taps
 * `Change destination`, and is then answered in plain text, is left with
 * nothing on screen to tap - not because the shop refuses a second change,
 * it does not, but because the way to ask for one went with the tap. Every
 * message sent to a driver with a passenger aboard ends in this card, which
 * is the fix: the buttons are always at the bottom of their chat.
 *
 * It is the card for THAT MOMENT, not three fixed buttons. While the car is
 * stopped with the waiting clock running there is deliberately one button,
 * `Moving`, because anything else there is a way to end a trip without
 * closing the clock - and the clock is $30 a minute of the driver's money.
 *
 * And the moment includes the road to the pickup, which it did not.
 *
 * Reported from the live base. A passenger changed their destination before
 * the chauffeur reached them; the chauffeur was told, correctly, and was
 * left with no way to say they had arrived, that nobody was there, or that
 * the passenger had called it off. This returned nothing at all unless
 * somebody was already in the car, so the change notice went out as plain
 * text - the very stranding the function exists to prevent, fixed for the
 * second half of the trip and not the first.
 */
export function liveTripActions(
  order: Pick<OrderRecord, 'orderNo' | 'kind' | 'status' | 'waitingSince'> & {
    arrivedAt?: string;
  },
): { id: string; title: string; command: string }[] {
  if (order.kind !== 'taxi') return [];

  if (order.status === 'on_the_way') {
    return nextActions(order.orderNo, 'on_the_way', 'driver', {
      canWait: true,
      waitingOpen: Boolean(order.waitingSince),
    });
  }

  // Driving to the pickup: the same two or three buttons the job card
  // itself carries at this stage, so a message sent in the middle of it
  // leaves the driver exactly where the card did.
  if (order.status === 'confirmed') {
    return nextActions(order.orderNo, 'confirmed', 'driver', {
      canWait: true,
      atPickup: Boolean(order.arrivedAt),
    });
  }

  return [];
}

/**
 * A passenger's answer to a destination their driver raised.
 *
 * Kept here, beside the ids it is the twin of, rather than where it is read.
 * The meaning is in the id because the TITLES are translated - "Acknowledged"
 * in Portuguese is not a string any router should match on - and an id whose
 * meaning nothing reads is a button that silently does nothing.
 *
 * Deliberately not part of `commandFromButtonId`: that turns a tap into a
 * STAFF command, and this is a customer tapping. The two must stay apart, or
 * a passenger's answer arrives at the staff parser.
 */
const DEST_ANSWER = /^dest_(ok|no)_(\d+)$/i;

/** The ids above, for the channel that has to pass them through untranslated. */
export function isDestAnswerId(id: string): boolean {
  return typeof id === 'string' && DEST_ANSWER.test(id.trim());
}

/** What one of them means, or null. */
export function destAnswerFromButtonId(
  id: string,
): { ok: boolean; digits: string } | null {
  const tapped = DEST_ANSWER.exec(String(id).trim());
  if (!tapped) return null;
  return { ok: (tapped[1] ?? '').toLowerCase() === 'ok', digits: tapped[2] ?? '' };
}

/**
 * Ring the customer, from the card.
 *
 * Only offered where there is something to ring ABOUT — a pin that does not
 * match the place. The number is already printed on the job card, but that
 * card is somewhere up the chat by the time a change of address arrives, and
 * a number you have to scroll for is a number nobody dials.
 *
 * A reply button cannot place a call: all it can do is send its id back. So
 * the tap is answered with the number on its own line, which WhatsApp makes
 * dialable, and with the two answers again — because tapping any button of a
 * message spends all of them, and an associate who rang the customer must
 * still be able to say yes or no.
 */
export function callCustomerButton(
  digits: string | number,
): { id: string; title: string } {
  return { id: `callcust_${digits}`, title: '📞 Call customer' };
}

export function isCallCustomerId(id: string): boolean {
  return /^callcust_\d{1,6}$/i.test(String(id).trim());
}

export function callCustomerFromButtonId(id: string): string | null {
  const tapped = /^callcust_(\d{1,6})$/i.exec(String(id).trim());
  return tapped ? (tapped[1] ?? '') : null;
}

/** The two buttons a passenger is given, so the ids are built where they are read. */
export function destAnswerButtons(
  // A number, as `orderDigits` hands it over, or a string a caller already
  // holds. Both end up in a template literal, and saying so stops the type
  // disagreeing with every call site.
  digits: string | number,
  ackTitle: string,
  keepTitle: string,
): { id: string; title: string }[] {
  return [
    { id: `dest_ok_${digits}`, title: ackTitle },
    { id: `dest_no_${digits}`, title: keepTitle },
  ];
}

/**
 * The way past a delivery code nobody can produce.
 *
 * A separate button rather than a word to type, because the person tapping it
 * is standing at a door holding food. It does not make skipping hard - it makes
 * skipping recorded, which is the part that changes behaviour.
 */
/**
 * The button on a parcel offer.
 *
 * A parcel has no kitchen to accept it, so the associate does. The job is
 * offered to everyone free and the first to tap this takes it - which is the
 * step that used to be missing entirely, leaving every parcel sitting at
 * `pending` waiting for a confirmation only a staff member could give.
 */
export function acceptButton(orderNo: string): { id: string; title: string; command: string } {
  const n = String(Number(orderNo.replace(/[^0-9]/g, '')));
  return { id: `confirm_${n}`, title: 'Accept', command: `${n} confirm` };
}

/**
 * Taking a DELIVERY, which is a different move from accepting a parcel.
 *
 * A parcel or a taxi has nobody else to accept it, so the associate's tap IS
 * the confirmation and it moves the order to `confirmed`. Food is already
 * cooked and the grocery is already picked: the status says `ready` and must
 * keep saying it, because the kitchen's word for "the food is up" is not the
 * associate's word for "I am coming for it".
 *
 * So this claims the job without moving it. The order stays ready, the
 * associate's name goes on it, and nobody else is offered or allowed it.
 */
export function takeJobButton(orderNo: string): { id: string; title: string; command: string } {
  const n = String(Number(orderNo.replace(/[^0-9]/g, '')));
  return { id: `take_${n}`, title: 'Accept', command: `${n} take` };
}

export function takeJobFromButtonId(id: string): string | null {
  const tapped = /^take_(\d{1,6})$/i.exec(String(id).trim());
  return tapped ? (tapped[1] ?? '') : null;
}

export function isTakeJobId(id: string): boolean {
  return takeJobFromButtonId(id) !== null;
}

/**
 * Tapped when there is nobody to take the parcel.
 *
 * "Nobody there", not "Nobody home": a parcel goes to an office, a shop, a
 * school or a building site at least as often as to a house, and an associate
 * standing outside a locked warehouse should not have to decide whether a
 * button about somebody's home applies to them.
 */
export function nobodyThereButton(orderNo: string): { id: string; title: string; command: string } {
  const n = String(Number(orderNo.replace(/[^0-9]/g, '')));
  return { id: `nobody_${n}`, title: 'Nobody there', command: `${n} nobody there` };
}

/**
 * One associate handing a job to another, offered as a tap each.
 *
 * The carrier gives it away rather than the other taking it: they are the one
 * who knows the bag is physically changing hands, and a job anybody could
 * claim is the hole this exists to close.
 */
export function transferButton(
  orderNo: string,
  phone: string,
  name: string,
): { id: string; title: string; command: string } {
  const n = String(Number(orderNo.replace(/[^0-9]/g, '')));
  const digits = phone.replace(/[^0-9]/g, '');
  return {
    id: `xfer_${n}_${digits}`,
    // Twenty characters is WhatsApp's limit, and a truncated name is still
    // the right person when there are three of them on a screen.
    title: (name || `+${digits}`).slice(0, 20),
    command: `${n} transfer ${digits}`,
  };
}

/**
 * The other way a parcel comes back: somebody is there, and the code is wrong.
 *
 * Kept apart from "nobody there" because they are different events to the
 * sender. A missed appointment is a nuisance; a code that will not verify may
 * mean the parcel was offered to the wrong person at the wrong door, and only
 * the sender can find out which.
 */
export function wrongCodeButton(orderNo: string): { id: string; title: string; command: string } {
  const n = String(Number(orderNo.replace(/[^0-9]/g, '')));
  return { id: `badcode_${n}`, title: 'Wrong code', command: `${n} wrong code` };
}

export function noCodeButton(orderNo: string): { id: string; title: string; command: string } {
  const n = String(Number(orderNo.replace(/[^0-9]/g, '')));
  return { id: `nocode_${n}`, title: 'No code', command: `${n} no code` };
}

export function nextActions(
  orderNo: string,
  status: OrderStatus,
  audience: Audience = 'staff',
  /**
   * Whether this order is waiting on a delivery code. Passed in rather than
   * looked up, so this module stays free of the database and can be reasoned
   * about from its arguments alone.
   */
  opts: {
    codeExpected?: boolean;
    /**
     * Nobody cooks this one, so accepting it is the associate's own act.
     *
     * True of a parcel and of a taxi alike. It was called `parcel` and read
     * off the kind, which left a taxi driver who had just accepted a job with
     * no button to say the passenger was in the car — the card offered
     * nothing until somebody typed `uplifted` from memory.
     */
    selfAccepted?: boolean;
    /**
     * This job can be put on hold at the kerb: a taxi, under way.
     *
     * Only a taxi, and only once the passenger is in it. There is nothing to
     * wait for before that, and a delivery stopping on the road is not
     * something anybody is charged for.
     */
    canWait?: boolean;
    /**
     * The car is at the pickup, so the next answers are about the passenger
     * rather than about getting there.
     */
    atPickup?: boolean;
    /** A stop is already open, so the one button that matters is Moving. */
    waitingOpen?: boolean;
    /**
     * This order belongs to a kitchen, so accepting it is theirs to do.
     *
     * The shop's own card drops Confirm when this is set. It is a courtesy
     * rather than a guard - a reply button never expires, so an old card can
     * still be tapped and the refusal has to live where the status moves - but
     * a button nobody is offered is a button almost nobody taps.
     */
    outletConfirms?: boolean;
    /**
     * Nothing is being cooked for this one: it was made before it was booked.
     *
     * True of a delivery a restaurant telephoned in. Those sit at `pending`
     * and never pass through `ready`, because there is no kitchen waiting to
     * mark anything up - so the driver's ladder had no case for them at all,
     * and the card that came back on accepting one carried the words "Tap
     * Uplifted when you have it" and no button to tap. Measured on UPL-00059.
     */
    alreadyMade?: boolean;
    /**
     * This job is already this associate's.
     *
     * A job nobody has taken offers one thing — Accept — and a job that is
     * theirs offers the next step. Passed in rather than looked up, like
     * everything else here, so this module can be reasoned about from its
     * arguments alone.
     */
    mine?: boolean;
  } = {},
): { id: string; title: string; command: string }[] {
  // "ORD-00007" -> "7": dispatchers read the short form, and it keeps titles
  // inside the 20-character limit.
  const n = String(Number(orderNo.replace(/[^0-9]/g, '')));

  // The title is what a person reads; the command is what the tap means. The
  // order number lives in the id, so a button can read "Delivered" rather than
  // spending half of WhatsApp's twenty characters repeating what the message
  // above it already says.
  const act = (
    id: string,
    title: string,
    command: string,
  ): { id: string; title: string; command: string } => ({ id, title, command });

  const confirm = act(`confirm_${n}`, 'Confirm', `${n} confirm`);
  const takeJob = act(`take_${n}`, 'Accept', `${n} take`);
  const ready = act(`ready_${n}`, 'Ready', `${n} ready`);
  const otw = act(`otw_${n}`, 'On the way', `${n} on the way`);
  // Shares the id, and therefore the command, with staff's own "On the way".
  // The two read differently because the people differ - an associate reports
  // that they have the food, a dispatcher records that it is moving - but it
  // is one transition, and the command has to stay what the id translates to.
  // Two buttons, same word, different meaning - which is right, because the
  // two people mean different things by it. An associate saying "uplifted"
  // means they have the food and the customer should be told. A kitchen
  // saying it means the food left the counter, which is worth the time it
  // happened and nothing else: only the person carrying it can say it is on
  // its way.
  const uplifted = act(`otw_${n}`, 'Uplifted', `${n} on the way`);
  // A taxi carries a person, and "uplifted" is what you do to a parcel. The
  // id and the command are the same move - the status machine does not care
  // what the cargo is - but the word a driver reads should match what they
  // just did, which is let somebody into the car.
  const onboard = act(`otw_${n}`, 'Passenger onboard', `${n} onboard`);
  // The two other ways a pickup ends. Both are things that happen at a kerb
  // with nobody in the car, and both were previously a telephone call to the
  // shop or nothing at all.
  //
  // Not found and cancelled are DIFFERENT events and must stay that way: one
  // is somebody who did not come, the other is somebody who changed their
  // mind. Told apart, the shop can see which of its passengers waste trips;
  // rolled into one, it cannot.
  const atPickup = act(`atpickup_${n}`, 'Arrived at pickup', `${n} at pickup`);
  const notFound = act(`nobody_${n}`, 'Passenger not found', `${n} nobody there`);
  const paxCancelled = act(`paxcancel_${n}`, 'Passenger cancelled', `${n} passenger cancelled`);
  const handedOver = act(`handover_${n}`, 'Uplifted', `${n} handover`);
  const delivered = act(`delivered_${n}`, 'Delivered', `${n} delivered`);
  // A passenger is not delivered. The command behind it stays `delivered`,
  // because that is the move; only the word on the button changes.
  const arrived = act(`delivered_${n}`, 'Passenger arrived', `${n} delivered`);
  // A taxi stopping at the passenger's request, and moving off again. Two
  // taps rather than a number typed at the end of a trip nobody can now
  // remember the shape of.
  const waiting = act(`wait_${n}`, 'Waiting', `${n} waiting`);
  const moving = act(`move_${n}`, 'Moving', `${n} moving`);
  // Raised by the driver, settled by the passenger. A request to go
  // somewhere else happens in the car, so the driver is who hears it — but a
  // driver who could change a destination could change the fare, and the
  // figure the passenger agreed is the whole of what the shop can show if
  // one is ever disputed.
  const changeDest = act(`changedest_${n}`, 'Change destination', `${n} change destination`);
  const cancel = act(`cancel_${n}`, 'Cancel', `${n} cancel`);

  // A kitchen only ever accepts, says the food is up, or hands it back. It never
  // dispatches or closes an order — that is the delivery associate's end of the job.
  if (audience === 'outlet') {
    switch (status) {
      // Ready is deliberately absent until the order is accepted. WhatsApp
      // has no disabled button - a reply button is on the message or it is
      // not - so the only way to stop a cook marking food ready for an order
      // nobody has taken is to leave it off until Confirm has been pressed.
      case 'pending':
        return [confirm, cancel];
      case 'confirmed':
        return [ready, cancel];
      // Food on the counter: the kitchen can see it leave, and often sees it
      // before anyone else does. The associate has the same button on their
      // own job card — whichever of them taps first moves the order, and the
      // second is told it has already moved rather than being refused.
      // Cancel stays on the message after the food is cooked. It is rare and
      // wasteful, but it happens - nobody comes, or the kitchen is closing -
      // and the alternative was a cook typing `31 cancel` from memory.
      case 'ready':
        return [handedOver, cancel];
      default:
        return [];
    }
  }

  // A delivery associate collects and delivers. Nothing else is theirs to decide.
  if (audience === 'driver') {
    switch (status) {
      // A parcel or a taxi is accepted by the associate rather than cooked by
      // a kitchen, so acceptance is the moment it becomes theirs to fetch. Food at the
      // same stage is still raw, and offering Uplifted there would send
      // somebody to stand over a fryer.
      case 'confirmed':
        // Two moments, not one. Driving to the pickup, the only things that
        // can happen are arriving and the passenger calling it off — "not
        // found" means nothing from the road. At the kerb it is the three
        // real answers, which is exactly WhatsApp's limit.
        if (opts.canWait) {
          return opts.atPickup ? [onboard, notFound, paxCancelled] : [atPickup, paxCancelled];
        }
        return opts.selfAccepted ? [uplifted] : [];
      // A job the kitchen telephoned in is already cooked - that is what one
      // of these IS - so `pending` is where it waits for somebody to collect
      // it, and it offers exactly what `ready` offers below. Any other kind
      // at `pending` is waiting on a kitchen's Confirm, and offering Uplifted
      // there would offer a move the ready-gate immediately refuses.
      case 'pending':
        if (!opts.alreadyMade) return [];
        return opts.mine ? [uplifted] : [takeJob];
      case 'ready':
        // One button on a job nobody has taken, and it is not Uplifted.
        //
        // Every associate on duty is offered the same job, and the card used
        // to open with the move that closes the kitchen's part of it — so
        // two people could be walking to the same counter, and the one who
        // lost the race found out by being refused at it. Accept first:
        // whoever taps it owns the job, and only then does the card offer
        // the thing you do once you are holding the bag.
        return opts.mine ? [uplifted] : [takeJob];
      // No Delivered button once a code is expected: typing the customer's four
      // digits IS the delivery, so a button beside it would either be a second
      // way to do the same thing or - worse - a button marked Delivered that
      // does not deliver.
      //
      // And deliberately no No-code button here either. It is the exception,
      // and the only button on the card an associate works from becomes the
      // path of least resistance - tapped out of habit, every drop unverified.
      // It appears on the wrong-code reply instead, which is when somebody
      // actually needs it.
      case 'on_the_way': {
        // One button while the car is stopped. Anything else on that card is
        // a way to end the trip without closing the clock.
        if (opts.waitingOpen) return [moving];
        if (opts.codeExpected) return [];
        // Three is WhatsApp's limit and a taxi uses all of it: stop the
        // clock, send them somewhere else, or finish.
        return opts.canWait ? [waiting, changeDest, arrived] : [delivered];
      }
      default:
        return [];
    }
  }

  switch (status) {
    case 'pending':
      return opts.outletConfirms ? [otw, cancel] : [confirm, otw, cancel];
    case 'confirmed':
      return [ready, otw, cancel];
    case 'ready':
      return [otw, cancel];
    case 'on_the_way':
      return [delivered];
    default:
      // Delivered and cancelled orders are finished; nothing to offer.
      return [];
  }
}

/** Just the fields `wantedBy` needs, so this module stays free of repo. */
type OrderLike = { deliverAt: string; deliverNote: string };

/**
 * When the customer asked for it, said the way they said it.
 *
 * Their own words first, because "before six" is not a time and turning it
 * into 18:00 on a card loses the half of it that matters. The clock time
 * follows in brackets where there is one, since that is what somebody
 * planning a round actually sorts by.
 */
export function wantedBy(order: OrderLike): string {
  if (!order.deliverAt && !order.deliverNote) return '';
  const clock = order.deliverAt
    ? new Date(order.deliverAt).toLocaleString('en-GB', {
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: config.store.timezone,
      })
    : '';
  if (order.deliverNote && clock) return `🕒 *Wanted ${order.deliverNote}* (${clock})`;
  return `🕒 *Wanted ${order.deliverNote || clock}*`;
}
