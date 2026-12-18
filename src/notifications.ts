import { config, money } from './config.ts';
import { spokenName } from './spoken-name.ts';
import { t, type Language } from './language.ts';
import { languageFor } from './services.ts';
import * as repo from './db/repo.ts';
import { sendText, sendButtons, sendTemplate, sendLocation, sendList } from './channels/whatsapp-send.ts';
import { nextActions, CANCEL_REASONS, describeAge, wantedBy } from './order-status.ts';
import { summariseStored } from './menu-options.ts';
import { waitingCharge as taxiWaitingCharge } from './taxi.ts';
import { checkRange, describePin, rangeWorthSaying } from './location.ts';
import { servedSpot } from './pin-check.ts';

/**
 * Tells the shop an order came in.
 *
 * Without this an order lands in the database and nobody finds out, which is
 * the difference between a demo and a shop that can trade.
 */
/**
 * One line to everyone running the shop, for something that needs a person.
 *
 * Logged as well as sent, because the case this exists for is a shop with no
 * staff numbers configured — where the warning would otherwise go nowhere and
 * the problem would stay invisible, which is the whole failure being fixed.
 */
export async function warnStaff(body: string): Promise<void> {
  if (config.staffNumbers.length === 0) {
    console.warn(`[notify] nobody to warn (STAFF_NUMBERS is empty): ${body.replace(/\s+/g, ' ')}`);
    return;
  }
  for (const staff of config.staffNumbers) {
    try {
      await sendText(staff, body);
    } catch (err) {
      console.error('[notify] could not warn staff:', err);
    }
  }
}

export async function notifyStaffOfNewOrder(orderNo: string): Promise<void> {
  if (config.staffNumbers.length === 0) {
    console.warn(`[notify] ${orderNo} placed but STAFF_NUMBERS is empty — nobody was told`);
    return;
  }

  const order = repo.findOrder(orderNo);
  if (!order) return;

  const isParcel = order.kind === 'parcel';
  // Read from the order's own kind, not from whether it has a shop. A grocery
  // order has one now, so the old test treated it as a restaurant order: the
  // dispatch desk saw a knife and fork beside somebody's shopping, and was
  // told a kitchen was cooking it.
  const isCooked = order.kind === 'restaurant';

  // A taxi carries a person. Nothing about it is a list of goods, and the
  // desk reading this card needs the two ends of the trip rather than a
  // trolley and an empty line where the items would be.
  const isTaxi = order.kind === 'taxi';

  const lines = [
    isTaxi
      ? `🚕 *New taxi job ${order.orderNo}*`
      : isParcel
        ? `📦 *New parcel job ${order.orderNo}*`
        : order.outlet
          ? `${isCooked ? '🍽️' : '🛒'} *New order ${order.orderNo}* — ${order.outlet.name}`
          : `🛒 *New order ${order.orderNo}*`,
    '',
    // A parcel has no line items — one bag and a description. A taxi has the
    // journey instead, written the way the passenger gave it.
    ...(isTaxi
      ? [
          `Collect: ${order.pickup?.address || (order.pickup ? 'pin only' : 'not given')}`,
          `Take to: ${order.address || (order.location ? 'pin only' : 'not given')}`,
          ...(order.parcelDetails ? [order.parcelDetails] : []),
        ]
      : isParcel
        ? [order.parcelDetails || 'Contents not described']
        : order.items.map((i) => {
            const chosen = summariseStored(i.options);
            return `${i.qty} x ${i.name}${chosen ? ` — _${chosen}_` : ''} — ${money(i.lineTotal)}`;
          })),
    '',
    order.total > 0
      ? `*Total ${money(order.total)}* (${order.status === 'pending' ? 'unconfirmed' : order.status})`
      : isTaxi
        ? '*Fare not set* — the chauffeur agrees it with the passenger'
        : '*Fee not set* — the associate agrees it with the sender at the pickup',
    // When it is wanted, on the desk's copy too. It is the one fact that
    // changes what to do with the order right now rather than later.
    ...(wantedBy(order) ? [wantedBy(order)] : []),
    ...(isParcel && order.pickup
      ? ['', `Uplift from: ${order.pickup.address || 'pin below'}`, `Sender ${order.customerName} +${order.contactPhone || order.phone}`]
      : []),
    // Somebody else prepares it, so the shop's line is the wait and the
    // collection rather than a picking list. Only a kitchen is described as
    // cooking — "Kitchen reckons about 20 minutes" over a bag of groceries is
    // the desk being told about a kitchen that does not exist.
    ...(order.outlet
      ? [
          `Uplift from ${order.outlet.name}${order.outlet.pickupAddress ? `, ${order.outlet.pickupAddress}` : ''}`,
          isCooked
            ? `Kitchen reckons about ${order.outlet.prepMinutes} minutes`
            : `Picking takes about ${order.outlet.prepMinutes} minutes`,
        ]
      : []),
    '',
    isParcel
      ? `To: ${order.recipientName} +${order.recipientPhone}`
      : isTaxi
        ? `Passenger: ${order.customerName}`
        : `${order.customerName}`,
    // Doorstep detail, which is often empty now that the pin carries the
    // location. Skipped rather than printed as a blank line — and skipped on
    // a taxi outright, where the address IS the destination and has been on
    // this card since the third line. The same line twice in one message is
    // read, checked against itself and trusted less.
    ...(order.address && !isTaxi ? [order.address] : []),
    `📞 +${order.contactPhone || order.phone}`,
    ...(order.location
      ? [
          '',
          describePin(
            order.location,
            rangeWorthSaying(
              order.location,
              config.store.serviceArea,
              servedSpot(order.location).served,
            ),
          ),
        ]
      : ['', '⚠️ No location pin on this order']),
  ];
  if (order.deliveryNote) lines.push(`Note: ${order.deliveryNote}`);

  const body = lines.join('\n');
  // The desk's own alert. No Confirm on it when a kitchen owns the order:
  // accepting is theirs, and the card is exactly where somebody taps without
  // reading. The refusal that actually enforces this lives in handleStaffMessage,
  // because a reply button never expires.
  const actions = nextActions(order.orderNo, order.status, 'staff', {
    outletConfirms: order.kind === 'restaurant' && order.outlet !== null,
  });

  for (const staff of config.staffNumbers) {
    // Buttons so dispatch is a tap rather than a typed command. Their titles are
    // themselves valid commands, so tapping and typing go through one parser and
    // anyone who prefers typing still can.
    if (actions.length > 0) await sendButtons(staff, body, actions);
    else await sendText(staff, body);

    // Then the pin as a map card of its own. The link in the text above is for
    // reading; this is the one a delivery associate taps to start navigating.
    if (order.location) {
      await sendLocation(staff, {
        latitude: order.location.latitude,
        longitude: order.location.longitude,
        name: `${order.orderNo} — ${order.customerName}`,
        ...(order.location.label || order.address
          ? { address: order.location.label || order.address }
          : {}),
      });
    }
  }
}

/**
 * What a cancelled customer is told.
 *
 * Named by whoever actually cancelled. A restaurant that cancels is named, so
 * the customer knows which kitchen let them down and can choose another; the
 * order number tells them nothing they can act on. But the shop is not allowed
 * to hide behind a restaurant's name — "they cancelled because you asked us to"
 * would be a lie, and an order the shop could not deliver is the shop's to own.
 */
function cancelledMessage(order: repo.OrderRecord): string {
  const known = CANCEL_REASONS.find((r) => r.internal === order.cancelReason);
  const firstName = spokenName(order.customerName);
  const lang = languageFor(order.phone);

  const byOutlet = order.cancelledBy === 'outlet' && Boolean(order.outlet?.name);
  const subject = byOutlet
    ? t('cancel_by_outlet', lang, { outlet: order.outlet?.name ?? '' })
    : // A trip is not an order. The word reaches a passenger who has just
      // waved a car away, and calling their ride an order is the same slip
      // as thanking them for their shopping.
      t(order.kind === 'taxi' ? 'cancel_plain_taxi' : 'cancel_plain', lang, {
        order: order.orderNo,
      });

  // An order the customer asked us to cancel is not something to apologise
  // for. Anything else is, and the regret goes first, before the explanation.
  const opening = known && !known.apologise ? t('cancel_done', lang, { name: firstName }) : t('cancel_sorry', lang, { name: firstName });

  // The reason is passed on as given, and the message ends there. Inviting
  // somebody to write back if it is "not right" implies the cancellation might
  // be a mistake and puts the work of chasing it on them.
  if (known) {
    return t('cancel_with_reason', lang, {
      opening,
      subject,
      reason: t(`reason_${known.key}`, lang),
    });
  }
  // A reason somebody typed, in whatever words they typed it. Not translated:
  // inventing a translation of a sentence a dispatcher wrote by hand would be
  // guessing at what they meant, in front of the customer.
  if (order.cancelReason && order.cancelReason !== 'No reason given') {
    return t('cancel_with_reason', lang, { opening, subject, reason: order.cancelReason });
  }
  return t('cancel_no_reason', lang, { opening, subject });
}

/**
 * Hands a conversation to a person.
 *
 * The one thing the agent genuinely cannot do is be a human being, and until
 * now "a staff member will follow up" went nowhere. Staff get the customer's
 * number as a tappable link so replying is one tap from the alert.
 */
/**
 * Sends every request for a person that nobody has received yet.
 *
 * Called at boot. A shop that has just set STAFF_NUMBERS for the first time
 * has customers waiting who were told, truthfully, that their request was
 * written down and somebody would come back to them - this is the somebody
 * coming back. Without it that promise expires quietly and the customer is
 * left worse off than if they had been refused.
 */
export async function flushHelpRequests(): Promise<number> {
  if (config.staffNumbers.length === 0) return 0;

  const waiting = repo.pendingHelpRequests();
  if (waiting.length === 0) return 0;

  let sent = 0;
  for (const r of waiting) {
    // Said plainly as old, because a complaint from three days ago read as if
    // it arrived this minute is answered in the wrong tone entirely.
    const aged = `${r.summary}

(asked for a person ${describeAge(r.createdAt)}, and nobody was reachable at the time)`;
    const told = await notifyStaffOfRequest(r.phone, aged, r.urgent).catch((err) => {
      console.error('[notify] a waiting help request could not be sent:', err);
      return 'no_staff' as const;
    });
    if (told === 'sent') {
      repo.markHelpDelivered(r.id);
      sent++;
    }
  }
  if (sent > 0) console.log(`[notify] ${sent} customer(s) who asked for a person have been passed on`);
  return sent;
}

export async function notifyStaffOfRequest(
  phone: string,
  summary: string,
  urgent = false,
): Promise<'sent' | 'no_staff'> {
  if (config.staffNumbers.length === 0) {
    console.warn(`[notify] ${phone} asked for a person but STAFF_NUMBERS is empty — nobody was told`);
    return 'no_staff';
  }

  const customer = repo.getCustomer(phone);
  const recent = repo.recentOrders(phone, 1)[0];

  const body = [
    urgent ? '🔴 *Customer needs help — urgent*' : '🙋 *Customer needs help*',
    '',
    summary.slice(0, 800),
    '',
    customer.name ? `${customer.name}` : 'Name not on file',
    `📞 +${customer.contactPhone || phone}`,
    `💬 https://wa.me/${phone.replace(/[^0-9]/g, '')}`,
    ...(recent ? [`Last order ${recent.orderNo} — ${recent.status}`] : ['No previous orders']),
    '',
    'Reply to them directly on WhatsApp — the agent has told them to expect a person.',
  ].join('\n');

  for (const staff of config.staffNumbers) await sendText(staff, body);
  return 'sent';
}

/**
 * Tells the customer their order moved.
 *
 * WhatsApp only allows free-form messages within 24 hours of the customer's last
 * message. Outside that window an approved template is the only route, so this
 * picks automatically and says plainly when neither is possible.
 */
/**
 * How a food order says goodbye.
 *
 * Only food. A bag of rice or a parcel carried across town gets the thank-you
 * alone - wishing somebody a good meal over a delivery that was not one reads
 * as a machine that does not know what it delivered.
 */
export const MEAL_SIGN_OFFS = [
  'signoff_order_again',
  'signoff_next_time',
  'signoff_meal',
  'signoff_food',
  'signoff_enjoy',
  'signoff_every_bite',
  'signoff_appetit',
];

/** Groceries. A wish about the day, not about a meal. */
export const SHOPPING_SIGN_OFFS = [
  'signoff_just_right',
  'signoff_see_you_next',
  'signoff_next_order',
  'signoff_here_for_you',
  'signoff_rest_of_day',
];

/** Parcels. Addressed to the sender, who is the one who paid and trusted us. */
export const PARCEL_SIGN_OFFS = [
  'signoff_moved_any_time',
  'signoff_trusting_us',
  'signoff_next_one',
  'signoff_carried',
  'signoff_good_to_help',
];

/**
 * Taxis. Addressed to a passenger who has just been driven somewhere.
 *
 * Built from lines the other pools already use rather than new ones, because
 * every wish that suits the end of a journey has been written here once
 * already. What a passenger must never be sent is the parcel pool: "thanks
 * for trusting us with it 📦" to somebody who was themselves the cargo.
 */
export const TAXI_SIGN_OFFS = [
  'signoff_rest_of_day',
  'signoff_see_you_next',
  'signoff_here_for_you',
  'signoff_good_to_help',
  'signoff_next_one',
];

/**
 * One of them, chosen by the order number rather than at random.
 *
 * Varied across customers, fixed for any one order. That second half is the
 * point: this message can be sent twice - a retry, a template fallback, a
 * dispatcher re-closing an order - and a customer who gets two goodbyes in
 * different words is talking to something unwell. It also means a complaint
 * about a particular message can be traced to the order that sent it.
 */
export function signOffFor(order: repo.OrderRecord, lang: Language = 'en'): string {
  // A pool per kind, because the wish has to be about what was actually
  // delivered. "Enjoy your meal" over a bag of rice and a bottle of bleach
  // reads as a message meant for somebody else, and a parcel sender was not
  // given anything to enjoy at all — what they gave was trust.
  const pool =
    order.kind === 'restaurant'
      ? MEAL_SIGN_OFFS
      : order.kind === 'grocery'
        ? SHOPPING_SIGN_OFFS
        : order.kind === 'taxi'
          ? TAXI_SIGN_OFFS
          : PARCEL_SIGN_OFFS;

  const n = Number(order.orderNo.replace(/[^0-9]/g, ''));
  const pick = Number.isFinite(n) ? n % pool.length : 0;
  return String.fromCharCode(10) + t(pool[pick] ?? pool[0] ?? 'signoff_meal', lang);
}

/**
 * The thanks, for what this customer actually did.
 *
 * One line, chosen by kind rather than written three times. A grocery customer
 * shopped, a restaurant customer ordered from a named kitchen, and a parcel
 * customer bought nothing at all — they chose the service to carry something.
 *
 * The restaurant line names the kitchen because the customer picked it by name
 * and knows it. The grocery line deliberately does not name the shop: with one
 * grocery nobody is ever shown which it is, so naming it here would introduce a
 * shop the customer has never heard of in the last message of the conversation.
 */
export function thanksFor(order: repo.OrderRecord, lang: Language = 'en'): string {
  if (order.kind === 'grocery') return t('thanks_grocery', lang);
  // Everything else is thanked for in the shop's own name.
  //
  // It used to read "Thank you for ordering from A Taste of Guyana Roti Shop
  // & Bakery!" — the shop thanking a customer on a kitchen's behalf, for a
  // transaction the kitchen was not party to. The food is the kitchen's and
  // the wish about it still names the meal; the order, the delivery and the
  // chat are the shop's, and the shop is who the customer has been talking
  // to all along.
  return t('thanks_store', lang, { store: config.store.name });
}

/**
 * The line that gives a customer their delivery code, or nothing.
 *
 * Nothing when codes are switched off, when the order predates them, or once it
 * has already been verified - re-sending a spent code invites somebody to read
 * out digits that no longer open anything, and makes the shop look confused
 * about its own delivery.
 */
export function doorCodeLine(
  order: repo.OrderRecord,
  lang: Language,
  /**
   * True when the person being written to IS the one at the door.
   *
   * The two sentences are not interchangeable and the difference only
   * appeared once a restaurant's order started carrying a recipient's name.
   * "Give it to Sharon, who reads it to the associate" is right when the
   * BUYER is being told; said to Sharon herself it is nonsense, and it
   * arrives in the one reply she gets by writing in with her own code.
   */
  readerIsRecipient = false,
): string {
  if (!config.deliveryCode) return '';
  const state = repo.deliveryCodeState(order.orderNo);
  if (!state.exists || state.verifiedAt) return '';
  const code = repo.deliveryCodeFor(order.orderNo);
  if (!code) return '';

  // Somebody else is at the door, so somebody else needs the digits.
  //
  // The recipient cannot be messaged directly: WhatsApp refuses a
  // business-initiated message to a number that has never written in, and no
  // template can carry a code generated seconds ago. So the buyer is told the
  // code is for them to pass on - which is how a parcel has always worked.
  // Without this every third-party delivery ends with the associate tapping
  // "No code", and the unverified count stops meaning anything.
  const to = order.recipientName?.trim();
  if (!readerIsRecipient && to && to !== order.customerName) {
    return t('door_code_for', lang, { code, name: to });
  }
  return t('door_code', lang, { code });
}

/**
 * The receipt, printed when the order is handed over.
 *
 * Until now the last priced thing a customer saw was the cart, before the
 * order existed. They were told their order arrived and never told what
 * arrived, or what the money was for - which is the one message where both
 * facts are finally settled.
 *
 * What was ORDERED, line by line, plus the delivery charge. Nothing here is
 * recalculated: every figure is read off the order as it was written, so the
 * receipt and the total the associate collected cannot drift apart.
 *
 * No padded columns. WhatsApp renders a plain message in a proportional font,
 * so spaces lined up here arrive ragged on a phone; the label goes in front of
 * each figure instead, which reads the same in any font.
 */
export function receiptLines(order: repo.OrderRecord, lang: Language): string[] {
  const isParcel = order.kind === 'parcel';

  // The time it was HANDED OVER, not the time it was ordered.
  //
  // A receipt is dated when the money changed hands, which on a delivery is
  // the doorstep - and the gap matters: an order placed at ten to eight and
  // delivered at half past nine carried a receipt saying 7:50, which is
  // neither when they paid nor when they got it.
  //
  // Falls back to the order's own time, so a receipt rendered before delivery
  // - a gallery, a test, a reprint of something still on the road - still
  // says something true rather than nothing.
  const when = (() => {
    const at = new Date(repo.deliveredAt(order.orderNo) || order.placedAt);
    if (Number.isNaN(at.getTime())) return '';
    // With the YEAR, and on a twelve-hour clock.
    //
    // It said "24 Nov, 14:12". Nobody decided to leave the year out — the
    // comments above argue about WHICH time to print and never about the
    // shape of it — and it does not matter at all on the day. It matters in
    // January, when somebody produces this message about a cash delivery
    // and the only record either side has says "24 Nov" with no year on it.
    // This shop takes no cards; the receipt IS the trail.
    //
    // And the clock follows the same rule everything else does here: the
    // shop writes 2:12 pm, not 14:12, or the receipt disagrees with the
    // message above it.
    return at.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: config.store.timezone,
    });
  })();

  // Deliberately without the order number: the line directly below this one
  // is "Order ORD-00042 delivered", and the same reference twice in one
  // message is a line read, checked against the other, and trusted less.
  const head = `🧾 *${t('receipt_title', lang)}*${when ? ` — ${when}` : ''}`;

  // A parcel bought nothing. Its fee was agreed and handed over at the uplift
  // by the person who sent it, so neither a goods line nor "paid at the door"
  // is true of one.
  if (isParcel) {
    return [
      head,
      '',
      `📦 ${order.parcelDetails || t('receipt_parcel_fee', lang)}`,
      // An unpriced parcel - one the associate agreed at the counter - has no
      // figure anybody here knows. Saying nothing is the only honest option:
      // the shop never learned what was settled.
      ...(order.total > 0
        ? ['', `*${t('receipt_parcel_fee', lang)} ${money(order.total)}* — ${t('receipt_paid_at_pickup', lang)}`]
        : []),
    ];
  }

  // How it was paid, from what was agreed when the order was placed. An
  // unrecognised method drops the clause rather than guessing: "Total $6,750"
  // on its own is true whatever the money was.
  const method = order.paymentMethod.startsWith('cash')
    ? t('receipt_paid_cash', lang)
    : order.paymentMethod.startsWith('card')
      ? t('receipt_paid_card', lang)
      : '';

  // A taxi's receipt: the fare the shop quoted, the waiting the driver
  // counted, and what the two come to.
  //
  // Still nothing where the shop never priced the trip — a tariff that
  // cannot place one end quotes no fare, the driver settles it in the car,
  // and "*Total $0* — paid in cash" at the end of a journey somebody has
  // just paid for is worse than silence.
  if (order.kind === 'taxi') {
    if (order.quotedFare <= 0 && order.waitedMinutes <= 0) return [];

    const waited = order.waitedMinutes > 0 ? taxiWaitingCharge(order.waitedMinutes) : 0;
    const trip = order.pickup?.address
      ? `${order.pickup.address} → ${order.address}`
      : order.address;

    return [
      head,
      '',
      ...(trip ? [`🚕 ${t('receipt_trip', lang)}: ${trip}`, ''] : []),
      `${t('receipt_fare', lang)} ${money(order.quotedFare)}`,
      // Only where there was any. "Waiting $0" is a charge that was never
      // made, which on a receipt reads as a question.
      ...(waited > 0
        ? [`${t('receipt_waiting', lang)} ${order.waitedMinutes} min ${money(waited)}`]
        : []),
      `*${t('receipt_total', lang)} ${money(order.quotedFare + waited)}*${method ? ` — ${method}` : ''}`,
    ];
  }


  // A RECEIPT FOR A JOB THIS SHOP TOOK NO ORDER FOR.
  //
  // On a delivery a restaurant telephoned in, the kitchen took the order and
  // priced the food; the only money this base handled is the charge collected
  // at the door. So there are no items - and the receipt printed the blank
  // line that belongs ABOVE a list of them and the blank that belongs below
  // it, one on top of the other, with "Goods $0" underneath announcing a meal
  // the cook reading it had priced himself.
  //
  // The rule for it was already here, written for the opposite case: with no
  // delivery charge, "a Delivery $0 line is a charge that was never made -
  // which on a receipt reads like a question rather than an answer". Nobody
  // asked what the same split should do with no GOODS. It is the same answer.
  const items = order.items.map((i) => {
    const chosen = summariseStored(i.options);
    return `${i.qty} x ${i.name}${chosen ? ` _${chosen}_` : ''} — ${money(i.lineTotal)}`;
  });

  return [
    head,
    '',
    ...(items.length > 0 ? [...items, ''] : []),
    // The split only where there is something to split. With no delivery
    // charge, "Goods $3,200" above "Total $3,200" is the same figure twice
    // and a "Delivery $0" line is a charge that was never made - which on a
    // receipt reads like a question rather than an answer.
    ...(order.deliveryFee > 0
      ? [
          // Only where this shop sold them something. Nothing in the bag is
          // this base's doing on a telephoned-in job, and a goods line reading
          // zero is the same question in the other column.
          ...(items.length > 0 ? [`${t('receipt_goods', lang)} ${money(order.subtotal)}`] : []),
          // Named, where the order was charged under a zone. A delivery
          // charge is the line a customer queries, and "Delivery $1,800" says
          // nothing about why; "Delivery to Diamond $1,800" answers the
          // question before it is asked.
          order.deliveryZone
            ? `${t('receipt_delivery', lang)} ${order.deliveryZone} ${money(order.deliveryFee)}`
            : `${t('receipt_delivery', lang)} ${money(order.deliveryFee)}`,
        ]
      : []),
    // The reward, where one was spent. Shown as a deduction rather than
    // folded into the total: a customer who used five hundred dollars of
    // points must see the five hundred dollars, or the scheme has given them
    // nothing they can point at.
    ...(order.rewardValue > 0
      ? [`${t('receipt_reward', lang)} −${money(order.rewardValue)}`]
      : []),
    `*${t('receipt_total', lang)} ${money(order.total)}*${method ? ` — ${method}` : ''}`,
  ];
}

/**
 * How a delivered order closes.
 *
 * Two shapes, differing in one receipt line. The unverified one states the fact
 * where a receipt would put it - before the thanks, not in place of them -
 * because the order did arrive and the only thing in question is how that was
 * proved. Leading with the qualification would make every flat phone battery
 * read as a failed delivery.
 *
 * The invitation to write back comes last, after the sign-off, so the actionable
 * line is the one left on the screen. It also keeps a warning from landing
 * immediately before "enjoy your meal".
 */
export function deliveredMessage(order: repo.OrderRecord, lang: Language): string {
  const unconfirmed = repo.deliveryCodeUnconfirmed(order.orderNo);
  const confirmed = repo.deliveryCodeConfirmed(order.orderNo);

  // Three shapes, not two. An order that never had a code is told neither
  // thing - it is not a confirmed delivery and it is not a failed one, and
  // saying either would be inventing a fact about it.
  const isTaxi = order.kind === 'taxi';
  const key = unconfirmed ? 'delivered_unverified' : confirmed ? 'delivered_confirmed' : 'delivered';
  // A passenger was not delivered. The trip ended, which is a different
  // sentence and the only one that is true of somebody who got out of a car.
  const receipt = isTaxi
    ? t('taxi_dropped_off', lang, { order: order.orderNo })
    : t(key, lang, { order: order.orderNo });
  // Receipt, then thanks, then the wish. The thanks used to be the tail of the
  // receipt line itself, which meant one sentence had to suit a bag of
  // groceries, a hot meal and a parcel alike.
  const nl = String.fromCharCode(10);
  // The order closes, then the receipt for it, then the manners.
  //
  // The receipt used to come first. It reads better this way round: the line
  // the customer is waiting for is the one that says it arrived, and a receipt
  // is what you are handed afterwards rather than something to scroll past to
  // find out whether your delivery is done.
  //
  // A taxi gets one too, now that the shop prices the trip. Where it could
  // not - a place the tariff cannot name - receiptLines returns nothing and
  // the message closes up rather than leaving the blank lines that block
  // would have sat between.
  //
  // The points earned go INSIDE a taxi's receipt rather than in a message of
  // their own, because a ride ends with one hand-over and a passenger
  // standing on a pavement should get one thing to read, not three.
  const lines = receiptLines(order, lang);
  const earned = isTaxi ? repo.pointsEarnedOn(order.orderNo) : 0;
  const gift = isTaxi ? repo.welcomePointsOn(order.orderNo) : 0;
  const head = [
    receipt,
    ...(lines.length > 0 ? ['', ...lines] : []),
    ...(earned > 0 ? ['', t('receipt_points', lang, { points: String(earned) })] : []),
    ...(gift > 0 ? [t('points_welcome', lang, { points: String(gift) })] : []),
    '',
    thanksFor(order, lang),
  ].join(nl);

  // Only the unconfirmed one invites a reply. On a delivery the customer
  // proved themselves, "anything wrong?" would be the shop asking a question
  // it already has the answer to.
  return head + signOffFor(order, lang) + (unconfirmed ? t('delivered_check', lang) : '');
}

/**
 * Tells a passenger their car is outside.
 *
 * Sent when the driver says they have reached the pickup, and it is the
 * whole point of that tap from the passenger's side: a car at a kerb that
 * nobody has mentioned is a car they do not know is theirs. It carries the
 * safety code again, because this is the minute before they get in, which is
 * the minute it is for.
 */
export async function notifyPassengerDriverOutside(orderNo: string): Promise<boolean> {
  const order = repo.findOrder(orderNo);
  if (!order || order.kind !== 'taxi') return false;
  if (!repo.withinServiceWindow(order.phone)) return false;

  const code = repo.safetyCodeFor(orderNo);
  const lang = languageFor(order.phone);
  // Without a code there is no sentence about one. The dash that used to go
  // in its place read "will say your safety code — before you get in", which
  // sends a passenger to the kerb listening for something nobody can say.
  return sendText(
    order.phone,
    code
      ? t('taxi_driver_outside', lang, { code })
      : t('taxi_driver_outside_nocode', lang),
  );
}

export async function notifyCustomerOfStatus(
  order: repo.OrderRecord,
  status: repo.OrderStatus,
  /**
   * Who moved it, appended to the message for troubleshooting.
   *
   * Empty unless DIAGNOSE_SOURCE is on, and it must stay that way outside a
   * session somebody is watching: this puts a kitchen's telephone number into
   * a customer's chat. It is never added to a template, which has no room for
   * it and would need re-approving.
   */
  movedBy = '',
): Promise<'text' | 'template' | 'skipped'> {
  // Everything below is fixed text rather than something the model wrote, so
  // it is the one part of the conversation that would otherwise stay English
  // however the customer has been writing.
  // NOT THE "ON ITS WAY" ON A TELEPHONED-IN DELIVERY, because on one of those
  // `order.phone` is the KITCHEN'S number, not a customer's.
  //
  // Measured: the cook received "A, your order UPL-00063 is on its way" -
  // addressed to the restaurant by the first word of its name, as though the
  // shop were the person waiting for the food - and then the code to hand to
  // Shawn. The customer on an uplift has never messaged this base, so every
  // word they get is one the kitchen holds down and forwards, and that pair
  // is written for the purpose in `tellTheKitchen`: news for the cook, and a
  // separate block to forward. This one arrived alongside them saying the
  // same thing in the wrong voice.
  //
  // AND NOT THE TWO BAD ENDINGS EITHER, for exactly the same reason.
  //
  // That question is now answered. A cancellation sent nobody anything at all
  // - measured on 13 December - leaving a cook on the telephone to somebody
  // asking where their food was. A return reached the kitchen in a sentence
  // written to be read by the person who ordered it ("message us when you are
  // ready") by a shop that did not order anything. Both are now sent by
  // `tellTheKitchen` in the shape that works: the fact for the cook, and a
  // separate block written to the customer for them to forward.
  //
  // Delivered still goes. A receipt belongs to the account that owes the
  // money, and on one of these that is the restaurant.
  if (
    order.kind === 'uplift' &&
    (status === 'on_the_way' || status === 'cancelled' || status === 'returned')
  ) {
    return 'skipped';
  }

  const lang = languageFor(order.phone);
  const message = customerStatusMessage(order, status, lang);
  if (!message) return 'skipped';
  const firstName = spokenName(order.customerName) || order.customerName;

  if (repo.withinServiceWindow(order.phone)) {
    const traced = movedBy
      ? message + String.fromCharCode(10) + String.fromCharCode(10) + `_[moved by ${/^[0-9]+$/.test(movedBy) ? '+' + movedBy : movedBy}]_`
      : message;
    await sendText(order.phone, traced);
    // Only now, and only on this route. The code is in the customer's hands
    // because this message carried it; the template below cannot, and claiming
    // otherwise would have the associate asking for digits nobody has.
    if (status === 'on_the_way' && doorCodeLine(order, lang)) repo.markCodeSent(order.orderNo);

    // The rating goes out as its own message, straight after. The one above
    // closes the order and carries the receipt and the goodbye; a question
    // under all of that is read as part of the signature and scrolled past.
    //
    // Only on this route, like the code above: the template that serves a
    // customer outside the 24-hour window cannot carry a list, and there is
    // no sense recording that somebody was asked something they never saw.
    // What this delivery earned, and what it adds up to. Sent before the
    // rating question: the good news first, and a customer who sees what
    // their last delivery was worth is readier to answer what they thought
    // of it.
    // A taxi's points are printed on its receipt, in the message above, so
    // this one would be the same news twice.
    // AND NOT A SHOP'S, on a delivery a restaurant telephoned in.
    //
    // Measured: the kitchen was told "+50 points on this delivery. You have 50
    // points - 950 to go for $500 off" about a meal it cooked for somebody
    // else. A shopper's loyalty scheme is not a trade account, and what a
    // restaurant's points are worth is Patrice's decision and not this
    // function's. The points are still earned and still recorded; the
    // consumer's wording is simply not sent to a business.
    if (status === 'delivered' && order.kind !== 'taxi' && order.kind !== 'uplift') {
      const earned = repo.pointsEarnedOn(order.orderNo);
      const gift = repo.welcomePointsOn(order.orderNo);
      if (earned > 0 || gift > 0) {
        const { balanceLines, deliveryOn, usualDelivery } = await import('./rewards.ts');
        const nl = String.fromCharCode(10);
        await sendText(
          order.phone,
          [
            ...(earned > 0 ? [t('points_earned', lang, { points: String(earned) })] : []),
            // The welcome on its own line, because it is a different thing
            // from what the delivery earned and folding the two together
            // would read as one generous delivery.
            ...(gift > 0 ? [t('points_welcome', lang, { points: String(gift) })] : []),
            // THIS delivery, not the one on their record. The order in hand
            // is where it actually went — a customer who redirected it mid-
            // flight was being told how many more deliveries to the village
            // they had just moved it away from.
            ...balanceLines(
              repo.pointsBalance(order.phone),
              lang,
              deliveryOn(order) ?? usualDelivery(order.phone),
            ),
          ].join(nl),
        );
      }
    }

    // AND NOBODY IS ASKED TO RATE WHAT THEY DID NOT SEE.
    //
    // "How did we do with UPL-00059?" went to the kitchen, about a doorstep
    // nobody there stood at. The one person who could answer it - the
    // customer - has never messaged this base. If a kitchen is to be asked
    // anything it is about the COLLECTION, which is the part they witnessed,
    // and that is a different question written for a different reader.
    if (status === 'delivered' && order.kind !== 'uplift') {
      const { shouldAsk, ratingAsk } = await import('./ratings.ts');
      const fresh = repo.findOrder(order.orderNo) ?? order;
      if (shouldAsk(fresh)) {
        const ask = ratingAsk(fresh);
        if (ask.kind === 'list' && (await sendList(order.phone, ask.text, ask.button, ask.rows))) {
          repo.recordRatingAsk(fresh.orderNo, fresh.phone, fresh.kind);
        }
      }
    }
    return 'text';
  }

  const templateName =
    status === 'on_the_way'
      ? config.templates.onTheWay
      : status === 'delivered'
        ? config.templates.delivered
        : '';

  if (!templateName) {
    console.warn(
      `[notify] ${order.orderNo} → ${status}: outside the 24h window and no template configured, so the customer was not told`,
    );
    return 'skipped';
  }

  await sendTemplate(order.phone, templateName, [firstName, order.orderNo, money(order.total)]);
  return 'template';
}

/**
 * Exactly what a customer is sent when an order moves, or '' when nothing is.
 *
 * Pulled out of the sending so it can be read without sending anything - by a
 * check, or by the walkthrough that prints one delivery end to end. A
 * walkthrough that rebuilds the message itself proves only that it can rebuild
 * the message: the parcel payment line was wrong for a week behind exactly
 * that shortcut.
 */
export function customerStatusMessage(
  order: repo.OrderRecord,
  status: repo.OrderStatus,
  lang: Language = 'en',
): string {
  const firstName = spokenName(order.customerName) || order.customerName;

  const freeForm: Partial<Record<repo.OrderStatus, string>> = {
    // A taxi is confirmed the moment an associate takes the job, and what the
    // passenger needs to know then is that a car is coming — not that an
    // order has been accepted and we will say when it leaves.
    confirmed:
      order.kind === 'taxi'
        ? t('taxi_confirmed', lang, { name: firstName, order: order.orderNo }) +
          // The code travels with the news that a car is coming, because the
          // two facts are only useful together: digits with no car are a
          // puzzle, and a car with no digits is a stranger pulling up.
          (() => {
            const code = repo.safetyCodeFor(order.orderNo);
            const nl = String.fromCharCode(10);
            return code ? nl + nl + t('taxi_safety_code', lang, { code }) : '';
          })()
        : t('confirmed', lang, { name: firstName, order: order.orderNo }),
    // A parcel was paid for at the pickup, before it went anywhere. Telling
    // the sender it is "payable to the delivery associate" asks them for the
    // money a second time, and tells whoever booked it to expect a bill that
    // is already settled.
    on_the_way:
      (order.kind === 'taxi'
        ? t('taxi_on_the_way', lang, { name: firstName }) +
          String.fromCharCode(10) +
          // The figure they agreed before the car was booked, repeated at
          // the moment they are sitting in it and wondering. Where the
          // tariff could not price the trip there is no figure to give, and
          // the shop says who to ask instead of inventing one.
          (order.quotedFare > 0
            ? t('taxi_fare_quoted', lang, { fare: money(order.quotedFare) })
            : t('taxi_fare_with_driver', lang))
        : order.kind === 'parcel'
        ? t('parcel_on_the_way', lang, {
            order: order.orderNo,
            name: order.recipientName || 'the recipient',
          })
        : t('on_the_way', lang, {
            name: firstName,
            order: order.orderNo,
            total: money(order.total),
          })) + doorCodeLine(order, lang),
    // The store name rather than the words, so a rename carries through here
    // too — this is the last thing a customer reads from every order.
    delivered: deliveredMessage(order, lang),
    // The reason is the difference between an apology and an explanation. A
    // customer told the kitchen ran out knows to try something else; one told
    // only "cancelled" assumes they did something wrong.
    cancelled: cancelledMessage(order),
    // The one message that goes to the sender rather than to whoever was
    // receiving: it is their parcel, coming back to them.
    // Which of the two it was. A missed appointment and a code that would not
    // verify are different events to the person who sent it: one is a nuisance,
    // the other means the parcel may have been offered at the wrong door, and
    // the sender is the only one who can find out which.
    // Three endings, not two. A parcel goes back to whoever sent it, and the
    // two reasons read differently to them. Everything else is going back to
    // the shop and the person being written to is the one who was not at the
    // door - so none of the parcel wording fits, and saying "coming back to
    // you" to somebody who was out is close to rude.
    returned: order.kind === 'taxi'
      ? t('taxi_no_show', lang, { order: order.orderNo })
      : order.kind === 'parcel'
      ? t(
          repo.returnReason(order.orderNo) === 'wrong_code'
            ? 'returned_wrong_code'
            : 'returned_to_sender',
          lang,
          { order: order.orderNo, name: order.recipientName || 'the recipient' },
        )
      : t('returned_nobody_home', lang, { order: order.orderNo }),
  };

  return freeForm[status] ?? '';
}
