/**
 * Staff commands over the same WhatsApp number.
 *
 * Deliberately parsed rather than run through the model: a dispatcher moving
 * twenty orders wants the same words to do the same thing every time, instantly
 * and at no cost per message. Conversation is the wrong tool for a work queue.
 */
import { bookingRefusal } from './blocked-numbers.ts';
import { config, money, dutyLimits } from './config.ts';
import { savePhotoFor, skusWithLocalImages, productImageUrl } from './product-images.ts';
import { menuLinkFor } from './outlet-qr.ts';
import * as repo from './db/repo.ts';
import { openTheKitchen, saysItIsOpen } from './kitchen-open.ts';
import {
  notifyCustomerOfStatus,
  notifyPassengerDriverOutside,
  warnStaff,
} from './notifications.ts';
import { sendLocationRequest, sendText } from './channels/whatsapp-send.ts';
import {
  STATUS_LABEL,
  statusLabel,
  STATUS_WORDS,
  cancelButtons,
  findCancelReason,
  isBackwards,
  commandFromButtonId,
  liveTripActions,
  nextActions,
  noCodeButton,
  nobodyThereButton,
  transferButton,
  wrongCodeButton,
  type Audience,
} from './order-status.ts';
import {
  dispatchToDrivers,
  offerNearestFirst,
  dropLines,
  tellTransferred,
  withoutPhone,
  offerWaitingWork,
  parcelUpliftCard,
  taxiPickupCard,
  carrierWord,
  carrierWordCapped,
  flushOutletTickets,
  onTheWayCard,
  tellAssociatesCancelled,
  tellKitchenCancelled,
  customerOnTheWay,
} from './dispatch.ts';
import { summariseStored } from './menu-options.ts';
import { mapsLink, type LocationPin } from './location.ts';
const chr10 = String.fromCharCode(10);
import {
  handleMenuPhoto,
  handleOnboardingCommand,
  handleStaffPin,
  isOnboardingCommand,
  ONBOARDING_HELP,
} from './onboarding.ts';
import type { IncomingImage } from './channels/types.ts';
import { checkRange, describePin, formatDistance, rangeWorthSaying } from './location.ts';
import { servedSpot as servedPinSpot } from './pin-check.ts';
import { DUTY_OFF } from './duty-buttons.ts';
import { tellWhoeverIsWaiting } from './waiting-list.ts';
import { fareAnswerFor } from './fare-ask.ts';
import { streetCommandFor } from './street-command.ts';
const servedPin = (p: { latitude: number; longitude: number }): boolean => servedPinSpot(p).served;
import type { OutboundMessage } from './channels/types.ts';
import { spokenName } from './spoken-name.ts';

export const isStaff = (phone: string): boolean => config.staffNumbers.includes(phone);
/**
 * The directory, not DRIVER_NUMBERS.
 *
 * Someone added to the base's own list of associates now reaches the
 * associate commands, and someone set `active = 0` stops reaching them. These
 * used to be two unrelated lists, so a person could be in the directory,
 * clocked on, and still be answered by the shopping agent - or, if their
 * number happened to be a shop's, by the kitchen commands.
 */
export const isDriver = (phone: string): boolean => repo.isActiveAssociate(phone);

/**
 * Moves an order and sets off everything that follows.
 *
 * One path for all three actors, because the consequences of a status belong to
 * the status and not to whoever tapped it. "Food ready" has to send a delivery associate
 * whether a cook, a dispatcher or the base owner pressed it — and if that lived
 * in each handler, one of them would eventually forget.
 */
/**
 * What a terminal order says, to the person who just tried to move it.
 *
 * One sentence of fact and one instruction, and the instruction depends
 * entirely on who is reading. "Do not prepare it" is a kitchen's instruction;
 * an associate cannot unprepare anything, and told that while standing
 * somewhere holding the food they learn nothing they can act on.
 */
function terminalMessage(order: repo.OrderRecord, who: 'staff' | 'outlet' | 'driver'): string {
  if (order.status === 'delivered') {
    return `${order.orderNo} is already *delivered* — nothing more to do.`;
  }
  if (order.status === 'returned') {
    return `${order.orderNo} has already been returned to ${order.customerName} — nothing more to do.`;
  }

  // The reason, because an associate at a door may be facing the customer and
  // "it was cancelled" with no explanation makes them look like the problem.
  const reason = order.cancelReason
    ? ` — ${order.cancelReason.charAt(0).toLowerCase()}${order.cancelReason.slice(1)}`
    : '';

  if (who === 'driver') {
    // Somewhere to put it, which costs nothing to say and is the difference
    // between an instruction and a dead end - there is nobody on the
    // administrative end to ring for a decision.
    const back =
      order.outlet?.name ?? (order.kind === 'parcel' ? order.customerName : 'the base');
    return [
      `🛑 ${order.orderNo} was cancelled${reason}.`,
      '',
      'Do not deliver it, and do not collect any money.',
      `Take it back to ${back}.`,
    ].join(chr10);
  }

  // The reason trails, rather than sitting mid-sentence: "was cancelled -
  // kitchen ran out and cannot be changed" reads as though the kitchen running
  // out is the thing that cannot be changed.
  if (who === 'outlet') {
    return `${order.orderNo} was cancelled and cannot be changed. Do not prepare it.${reason ? ` Reason:${reason.replace(/^ — /, " ")}.` : ''}`;
  }
  return `${order.orderNo} was cancelled and cannot be changed.${reason ? ` Reason:${reason.replace(/^ — /, " ")}.` : ''}`;
}

/**
 * What a kitchen is told when the offer could not go anywhere.
 *
 * Two different facts, and a cook can act on each: queued behind a band that
 * is all out, or nobody on duty to ask at all. Both say plainly that the
 * customer has not been told anything, because the whole of this flow rests
 * on the kitchen knowing what its customer does and does not believe.
 */
export function nobodyAskedYet(orderNo: string, everybodyBusy: boolean): string {
  const chr10 = String.fromCharCode(10);
  return everybodyBusy
    ? [
        `\u23f3 *${orderNo}* \u2014 every delivery associate is out with one.`,
        '',
        'It is queued and goes out the moment somebody finishes. Nothing has reached your customer yet.',
      ].join(chr10)
    : [
        `\u26a0\ufe0f *${orderNo}* \u2014 nobody could be asked.`,
        '',
        'No delivery associate is on duty. Ring the base. Nothing has reached your customer.',
      ].join(chr10);
}

/**
 * The kitchen hears how the offer went, whichever way it went.
 *
 * Named and exported rather than written inline in the booking, where it was
 * a `.then` nothing could reach: a sabotage pass replaced the send with a
 * discard and every check still passed, because they all read the sentence
 * this sends and none of them watched it leave. The booking calls this, and
 * so do the checks.
 */
export async function reportTheOffer(
  whatsapp: string,
  orderNo: string,
  how: string,
): Promise<void> {
  if (how === 'sent') return;
  await sendText(whatsapp, nobodyAskedYet(orderNo, how === 'all_busy'));
}

/**
 * What a kitchen hears about a delivery it telephoned in, and when.
 *
 * IT USED TO HEAR NOTHING AFTER THE BOOKING. Not when an associate accepted,
 * not when one arrived, not if nobody took it at all. The cook typed a line,
 * got a confirmation, and that was the last word from the base about a job
 * they were standing over with a bag of food going cold.
 *
 * AND THE CUSTOMER WAS TOLD "ON ITS WAY" AT THE BOOKING. Both halves of their
 * message went out the moment the line was typed, so a cook forwarded "your
 * order is on its way" with the roti on the counter and nobody coming. Eleven
 * minutes of an unclaimed job is eleven minutes of a customer believing
 * something untrue, with no way to find out otherwise - they have never
 * messaged this base in their life, so every word they get is one the kitchen
 * holds down and forwards.
 *
 * Only on an uplift. An order placed through the base reaches a customer who
 * wrote to us themselves and is answered directly.
 */
async function tellTheKitchen(
  orderNo: string,
  stage: 'accepted' | 'on_the_way' | 'cancelled' | 'returned',
): Promise<void> {
  const order = repo.findOrder(orderNo);
  if (!order?.outlet || order.kind !== 'uplift') return;
  const shop = repo.outletById(order.outlet.id);
  if (!shop?.whatsapp) return;

  // Said out loud rather than swallowed. Outside the twenty-four hours Meta
  // refuses a plain message, and a customer never told their food is coming
  // is the whole fault this exists to fix.
  if (!repo.serviceWindowOpen(shop.whatsapp)) {
    console.warn(
      `[outlet] ${orderNo} reached ${stage} but ${shop.name} is outside the window \u2014 nothing forwarded`,
    );
    return;
  }

  const name = order.driverName || (stage === 'accepted' ? 'a delivery associate' : 'the associate');
  if (stage === 'accepted') {
    const who = [order.driverPhone ? `+${order.driverPhone}` : '', order.driverVehicle]
      .filter(Boolean)
      .join(' \u00b7 ');
    await sendText(
      shop.whatsapp,
      [
        `\u{1F372} *${orderNo}* \u2014 ${name} is coming for it.`,
        ...(who ? [who] : []),
        '',
        'Have it bagged. I will send you the message for your customer when it leaves with them.',
      ].join(chr10),
    );
    return;
  }

  // THE TWO WAYS ONE OF THESE ENDS BADLY, which the kitchen heard nothing
  // useful about.
  //
  // Cancelled sent NOBODY anything - measured on 13 December - so a cook was
  // on the telephone to a customer asking where their food was, with no word
  // from the base at all. Returned reached the kitchen correctly but gave
  // them nothing to pass on, and the person who ordered the food was the last
  // to know it was coming back.
  //
  // Both follow the shape the on-the-way pair established: the fact for the
  // cook, then a separate block written to the customer for them to forward.
  if (stage === 'cancelled' || stage === 'returned') {
    const { customerCancelled, customerNotDelivered } = await import('./dispatch.ts');
    // A CANCELLATION IS ANNOUNCED ONCE. The notice that calls the kitchen off
    // already names the reason and asks for the forward, so what is left to
    // add is the block itself. A return has no such notice, so it says the
    // fact first.
    if (stage === 'returned') {
      await sendText(
        shop.whatsapp,
        [
          `\u{1F372} *${orderNo}* \u2014 ${name} is bringing it back to you.`,
          '',
          'There was nobody at the door. Forward the next message to your customer.',
        ].join(chr10),
      );
    }
    await sendText(
      shop.whatsapp,
      stage === 'cancelled' ? customerCancelled(order) : customerNotDelivered(order),
    );
    return;
  }

  await sendText(
    shop.whatsapp,
    [
      `\u{1F372} *${orderNo}* \u2014 ${name} has it and is on the way.`,
      '',
      'Forward the next message to your customer.',
    ].join(chr10),
  );
  await sendText(shop.whatsapp, customerOnTheWay(order));

  // The code has now reached the customer, by the only route to them that
  // exists. Recorded here because the message that used to carry it - and
  // used to do this - is the one suppressed for an uplift: without it the
  // base would believe nobody had been given the digits the associate is
  // about to ask for.
  repo.markCodeSent(orderNo);
}

async function applyStatus(
  order: repo.OrderRecord,
  status: repo.OrderStatus,
  reportedBy: 'staff' | 'outlet' | 'driver' = 'staff',
  /**
   * The number that did it.
   *
   * Every caller passes this now. Only the associate's did before, so the
   * trail recorded a role for everything else — "confirmed by outlet" — and
   * the one question worth asking of a disputed order, *which telephone*, had
   * no answer in the one place built to answer it.
   */
  byPhone = '',
  /** What they actually sent, recorded beside the change it caused. */
  said = '',
): Promise<{ body: string; status: repo.OrderStatus }> {
  // Delivered and cancelled are the end. The buttons on an old message do not
  // disappear when an order moves on, so a cook tapping "Confirm" twenty
  // minutes after a cancellation would otherwise revive it and start cooking
  // something nobody wants.
  if (order.status === 'cancelled' || order.status === 'delivered' || order.status === 'returned') {
    return { body: terminalMessage(order, reportedBy), status: order.status };
  }

  // A delivery associate cannot cancel, ever.
  //
  // Their own handler already refuses anything but uplifted and delivered, so
  // this is defence in depth - put here because every actor passes through
  // this function and nothing else is a single choke point. An associate is at
  // a door with the food in their hand; whatever has gone wrong there, voiding
  // the order is not the answer, and a cancellation is the one move with no
  // way back. If a code will not verify they deliver it unverified; if nobody
  // is home that is a conversation for the base, not a button on a bike.
  if (reportedBy === 'driver' && status === 'cancelled') {
    return {
      body: `${order.orderNo} cannot be cancelled from here. Deliver it, or ring the base.`,
      status: order.status,
    };
  }

  // Forward, or cancelled. Never back.
  //
  // Checked here rather than in each handler because every actor reaches
  // this function, and the buttons that make it reachable never expire: the
  // first message about an order still offers Confirm a week later.
  if (isBackwards(order.status, status)) {
    return {
      body:
        `${order.orderNo} is already *${STATUS_LABEL[order.status]}* - it cannot go back to ` +
        `*${STATUS_LABEL[status]}*. Cancel it if something is wrong.`,
      status: order.status,
    };
  }

  // Said out loud on the server, every time, whoever did it. An order moving
  // is the thing a shop argues about afterwards — "we never confirmed that" —
  // and until now the only record was a role. A log line costs nothing and
  // means the answer exists before anybody thinks to look for it.
  console.log(
    `[status] ${order.orderNo} ${order.status} → ${status}` +
      ` by ${byPhone ? `+${byPhone}` : reportedBy}` +
      (said ? ` — sent ${JSON.stringify(said.slice(0, 80))}` : ''),
  );

  repo.setOrderStatus(order.orderNo, status);
  // The two moments an order is measured by, stamped as they happen. Written
  // once each, so a tap on an old message cannot move them.
  // The trail. One row per thing that happened, with who did it, written
  // beside the status change rather than inside setOrderStatus - the status is
  // the state, this is the history, and a caller that does one without the
  // other is a caller whose story has a hole in it.
  // Words a person reads, not the status keys. "on_the_way" is what the
  // column is called; "uplifted" is what happened. And a parcel reaching
  // `confirmed` is an associate accepting the job, which is a different act
  // from a kitchen accepting an order.
  const happened =
    status === 'on_the_way'
      ? 'uplifted'
      : status === 'confirmed' && order.kind === 'parcel' && reportedBy === 'driver'
        ? 'accepted'
        : status === 'confirmed'
          ? 'confirmed'
          : status;

  // Who did it, said once. The actor's name carries that already when there
  // is one, so the role is added only when there is not - a kitchen and a
  // dispatcher have no entry in the associate list.
  const role = byPhone ? '' : `by ${reportedBy}`;
  // What they sent, kept beside the change. A role answers "a kitchen did it";
  // the words answer "a kitchen tapped Confirm at 01:19", which is the thing
  // somebody disputing an order actually needs.
  const words = said.trim() ? `sent "${said.trim().slice(0, 60)}"` : '';

  repo.recordEvent(
    order.orderNo,
    happened,
    byPhone,
    [
      status === 'cancelled'
        ? [role, order.cancelReason].filter(Boolean).join(': ')
        : status === 'returned'
          ? repo.returnReason(order.orderNo)
          : status === 'delivered'
            ? repo.deliveryCodeState(order.orderNo).verifiedAt
              ? 'code verified'
              : repo.deliveryCodeUnconfirmed(order.orderNo)
                ? 'code NOT verified'
                : role
            : role,
      words,
    ]
      .filter(Boolean)
      .join(' — '),
  );

  if (status === 'ready') repo.markReadyAt(order.orderNo);
  if (status === 'on_the_way') repo.markUpliftedAt(order.orderNo);
  // Who took it, recorded here rather than read off the order later: the job
  // can be transferred afterwards, and a parcel's money stays with whoever
  // collected it at the pickup.
  if (status === 'on_the_way' && reportedBy === 'driver' && byPhone) {
    repo.markUpliftedBy(order.orderNo, byPhone);
  }
  const updated = { ...order, status };

  const notes: string[] = [];
  // What a cook can actually do something about. Everything else a status
  // change produces - the customer was told, the base was told - is the
  // shop's bookkeeping, and a kitchen that reads it after every tap soon
  // reads nothing. Whether an associate is coming is the exception: that one
  // decides whether the food waits on a counter or on nobody.
  const kitchenNotes: string[] = [];

  // The moment the food exists, a delivery associate is sent — and only now, or they stand
  // in the restaurant watching a fryer.
  //
  // Parcels are not dispatched from here at all. They are offered at booking,
  // and accepting one assigns it; this used to fire on a parcel reaching
  // `confirmed`, which after the change meant tapping Accept sent the whole
  // job card out again - so the associate got the uplift card and a second
  // card for the same parcel, each with its own Uplifted button. The old
  // mechanism, left running beside the new one.
  const dispatchNow = status === 'ready';
  if (dispatchNow) {
    try {
      const how = await offerNearestFirst(order.orderNo);
      notes.push(
        how === 'sent'
          ? '🛵 Delivery associate dispatched to uplift.'
          : how === 'all_busy'
            ? '⏳ Every delivery associate is carrying one — queued, and it goes out as soon as somebody finishes.'
            : '⚠️ No delivery associate was told — DRIVER_NUMBERS is empty.',
      );
      // A queue is not a fault and must not read like one. Sending a kitchen
      // to ring the base because every associate happens to be out points them
      // at somebody who can do nothing about it.
      if (how === 'all_busy') {
        kitchenNotes.push(
          '⏳ Every delivery associate is out. This will be collected as soon as one is free.',
        );
      } else if (how !== 'sent') {
        kitchenNotes.push('⚠️ Nobody has been sent to uplift this yet — ring the base.');
      }
    } catch (err) {
      console.error('[staff] failed to dispatch a delivery associate:', err);
      notes.push('⚠️ Status saved, but dispatching a delivery associate failed.');
      kitchenNotes.push('⚠️ Nobody has been sent to uplift this yet — ring the base.');
    }
  }

  // 'ready' is on purpose not told to the customer: from their side, food on a
  // counter waiting for a delivery associate is indistinguishable from food still cooking,
  // and a message about it only invites "so where is it?". Reported as a
  // decision rather than as a failed send, or the operator chases a bug.
  // A cancellation has to reach whoever else was working on it. A kitchen that
  // keeps cooking an order the base cancelled is wasted food and wasted money.
  if (status === 'cancelled' && order.outlet) {
    const told = await tellKitchenCancelled(order.orderNo, order.status !== 'pending');
    if (told) notes.push(told);
  }

  // Anyone already sent to fetch it. A job card only goes out once the food is
  // cooked, so before 'ready' there is nobody on the road to call back - and
  // after it, an associate who is not told rides to a kitchen with nothing for
  // them.
  if (status === 'cancelled' && ['ready', 'on_the_way'].includes(order.status)) {
    try {
      const reached = await tellAssociatesCancelled(order.orderNo);
      notes.push(
        reached > 0
          ? `Delivery associate called off (${reached}).`
          : '⚠️ Nobody was called off - no delivery associate could be reached.',
      );
      // Cancelled out from under them, so they are free again - and whatever
      // was cooked while they were carrying this is still waiting. The
      // associate is read off the order, because the person who cancelled it
      // is not the person who was carrying it.
      if (order.driverPhone) {
        void offerWaitingWork(order.driverPhone).catch((err) =>
          console.error('[staff] could not offer the next job after a cancellation:', err),
        );
      }
      if (reached === 0) {
        kitchenNotes.push('⚠️ A delivery associate may still turn up for this — turn them away.');
      }
    } catch (err) {
      console.error('[staff] failed to call off an associate:', err);
      notes.push('⚠️ Status saved, but calling off the delivery associate failed.');
      kitchenNotes.push('⚠️ A delivery associate may still turn up for this — turn them away.');
    }
  }

  if (status === 'ready') {
    notes.push('Customer not told — nothing has changed for them until it moves.');
  } else {
    try {
      const how = await notifyCustomerOfStatus(updated, status, config.diagnoseSource ? byPhone || reportedBy : '');
      // A taxi driver does not need telling that the passenger was told.
      //
      // On a delivery it matters: the customer is somewhere else, and
      // whether they have heard decides whether the associate should ring
      // them. In a taxi the passenger is sitting there, or standing at the
      // window — the driver can see them. What is still worth saying is when
      // the message FAILED to go, because that is a fact they cannot see.
      if (updated.kind !== 'taxi' || how === 'skipped') {
        // AND "NOT NOTIFIED" IS NOT TRUE OF A TELEPHONED-IN DELIVERY.
        //
        // On one of these the customer is never written to directly - they
        // have never messaged this base - so every word reaches them as a
        // block the kitchen forwards. Reporting the deliberate skip as a
        // failure sent staff chasing a 24-hour window that was never the
        // route.
        // AND "CUSTOMER NOTIFIED" IS NOT TRUE OF ONE EITHER.
        //
        // The other half of the same wording. On a telephoned-in delivery the
        // message went to the RESTAURANT - its receipt, which is correct,
        // because the account that owes the money is the shop - and the
        // person eating was never written to at all. Reporting that as the
        // customer having been notified tells staff a delivery was confirmed
        // to somebody who has heard nothing.
        notes.push(
          updated.kind === 'uplift'
            ? how === 'skipped'
              ? 'Kitchen given the block to forward to the customer.'
              : 'Restaurant told — the customer hears it from them.'
            : how === 'skipped'
              ? '⚠️ Customer NOT notified — outside the 24h window and no template set up.'
              : `Customer notified${how === 'template' ? ' (via template)' : ''}.`,
        );
      }
    } catch (err) {
      console.error('[staff] failed to notify customer:', err);
      notes.push('⚠️ Status saved, but notifying the customer failed.');
    }
  }

  // A collection reported by the kitchen is news to the base. Staff did not
  // do it and the associate has not said anything yet, so without this the
  // only people who know the food has left are the cook and the customer.
  //
  // Not sent when staff moved it themselves: telling somebody what they just
  // did is the noise that makes people stop reading alerts.
  if (status === 'on_the_way' && reportedBy === 'outlet') {
    const who = order.outlet?.name ?? 'The kitchen';
    const associate = order.driverPhone
      ? [order.driverName, `+${order.driverPhone}`, order.driverVehicle].filter(Boolean).join(' · ')
      : 'not recorded yet';
    await warnStaff(
      [
        `*${order.orderNo}* uplifted from *${who}*.`,
        '',
        'Reported by the kitchen, not by the associate.',
        `Delivery associate: ${associate}.`,
        'The customer has been told it is on the way.',
      ].join(String.fromCharCode(10)),
    );
    notes.push('Shop told.');
  }

  // THE KITCHEN HEARS WHEN SOMEBODY IS COMING, AND WHEN THE FOOD HAS GONE.
  //
  // It used to hear neither. A phoned-in order was confirmed to the cook the
  // moment they typed the line and then nothing, ever: not when an associate
  // accepted, not when one arrived, not if nobody took it at all. The only
  // party kept informed about a job the kitchen is standing over was the
  // base.
  //
  // Only on an uplift. On an order placed through the base the customer wrote
  // to us themselves and is told directly; here they have never messaged the
  // base in their life, so every word they get is one a cook holds down and
  // forwards.
  if (order.kind === 'uplift' && order.status !== status && status === 'on_the_way') {
    await tellTheKitchen(order.orderNo, 'on_the_way');
  }

  // And the two ways it ends badly, on the same rule and for the same reason.
  if (
    order.kind === 'uplift' &&
    order.status !== status &&
    (status === 'cancelled' || status === 'returned')
  ) {
    await tellTheKitchen(order.orderNo, status);
  }

  // A kitchen is not a dispatcher. After a tap it wants the fact and nothing
  // else: which order, and where it now stands. That the customer was told,
  // that an associate was sent, that the base was told - all useful to the
  // people running the base, all bookkeeping to a cook. A cook who reads
  // three lines after every tap soon reads none of them.
  //
  // Warnings survive the cut, and that is the point of the cut rather than an
  // exception to it. "No delivery associate was told" means nobody is coming
  // for the food; dropping it for the sake of brevity would leave a kitchen
  // waiting on somebody who was never sent. Silence when all is well, and a
  // line only when something needs doing.
  if (reportedBy === 'outlet') {
    const problems = kitchenNotes;
    return {
      body: [`*${order.orderNo}* ${statusLabel(status, order.kind)}.`, ...problems].join(
        String.fromCharCode(10),
      ),
      status,
    };
  }

  return {
    body: `${order.orderNo} → *${statusLabel(status, order.kind)}*.\n${notes.join('\n')}`,
    status,
  };
}

/**
 * A photograph of a product, sent in from the base floor.
 *
 * The SKU is checked against the catalogue before anything is written. A
 * typo would otherwise leave a file nothing ever reads, and the basekeeper
 * would be standing in the aisle believing the job was done.
 */
function saveProductPhoto(sku: string, image: IncomingImage): string {
  const product = repo.getProductBySku(sku);
  if (!product) {
    return [
      `No product with SKU *${sku}*.`,
      '',
      'Check it against the list from `npm run photos:wanted`, or send the photo without a caption to add a menu instead.',
    ].join(chr10);
  }

  const done = savePhotoFor(product.sku, image);
  if (!done.saved) return `Could not save that: ${done.reason}.`;

  const covered = repo.productCount();
  const have = skusWithLocalImages().length;
  return [
    `${done.replaced ? '🔄 Replaced' : '📸 Saved'} the photo for *${product.name}* (${product.sku}).`,
    '',
    `${have} of ${covered} products now have one.`,
    ...(config.publicBaseUrl
      ? []
      : ['', '⚠️ PUBLIC_BASE_URL is not set, so customers will not be shown it yet.']),
  ].join(chr10);
}

/**
 * Where the delivery associates are, as well as anyone can know.
 *
 * WhatsApp gives a business a pin, not a track. Live location is a consumer
 * feature and does not reach a business number, so there is no continuous
 * trace to show - only the last position each associate gave us, and when.
 *
 * Two things give one: a pin they shared, and every doorstep they delivered
 * to, which is the position nobody has to ask for because they were
 * demonstrably standing on it when they tapped Delivered.
 *
 * The age matters more than the position. Six minutes old is where they are;
 * two hours old is where they were, and saying so is the difference between
 * a dispatcher trusting it and being misled by it.
 */
/**
 * One associate, by name or by number, out of the directory.
 *
 * The DIRECTORY, not `config.driverNumbers`. This used to search the
 * environment variable, which is the seed and not the list — so an associate
 * the base had added itself could be clocked on, carrying an order and
 * visible in every other report, and still answer "no delivery associate
 * matching that" to the one person trying to find out where they were.
 */
function findAssociate(named: string): string {
  const wanted = named.trim().toLowerCase();
  const digits = wanted.replace(/[^0-9]/g, '');
  const roster = repo.associateNumbers();
  const found = roster.find((p2) => {
    if (digits.length >= 6 && p2.includes(digits)) return true;
    const who = repo.getAssociate(p2);
    return Boolean(who?.name && who.name.toLowerCase().includes(wanted));
  });
  return found ?? '';
}

async function describeAssociates(): Promise<string> {
  const roster = repo.associateNumbers();
  if (roster.length === 0) {
    return 'No delivery associates are active. Add them to the directory, or set DRIVER_NUMBERS to seed it.';
  }

  const now = Date.now();
  const lines = roster.map((phone) => {
    const who = repo.getAssociate(phone);
    const at = repo.getAssociateLocation(phone);
    const carrying = repo.activeJobsFor(phone);

    const title = [who?.name || `+${phone}`, who?.vehicle].filter(Boolean).join(' · ');
    const since = repo.onDutySince(phone);
    // On or off first, because it decides whether the rest matters: a
    // position for somebody who went home is history, not a dispatch.
    const out = [`${since ? '🟢' : '⚪'} *${title}*` + (since ? '' : '  (off duty)')];
    if (who?.name) out.push(`   +${phone}`);

    if (at) {
      const mins = Math.max(0, Math.round((now - new Date(at.updatedAt).getTime()) / 60_000));
      const how = at.source === 'delivery' ? 'last drop-off' : 'pin they sent';
      const stale = mins > 60 ? ' ⚠️' : '';
      out.push(`   📍 ${describeAge(mins)} (${how})${stale}`);
      out.push(`   ${mapsLink(at)}`);
    } else {
      out.push('   📍 no position yet');
    }

    out.push(
      carrying.length > 0
        ? `   Carrying ${carrying.map((o) => o.orderNo).join(', ')}`
        : '   Nothing with them',
    );
    return out.join(String.fromCharCode(10));
  });

  // A blank line between each, so three associates do not read as one block.
  return [
    '*Delivery associates*',
    ...lines,
    'Send `where <name>` to ask one of them for a fresh pin.',
  ].join(String.fromCharCode(10) + String.fromCharCode(10));
}

/** Minutes, in words a dispatcher reads at a glance. */
function describeAge(mins: number): string {
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

/**
 * The review list: every number the base has stopped, and why.
 *
 * THE JOB NUMBERS ARE THE POINT. "Blocked for three undelivered" is a verdict;
 * `TXI-41, ORD-39, TXI-38` is evidence somebody can open and look at, which is
 * what a review is for. A staff member reading this has to be able to tell a
 * prankster from a customer whose street floods.
 */
function blockedReport(): string {
  const stopped = repo.blockedNumbers();
  const { blocking, limit } = config.noShow;

  // WHILE IT IS OFF, the useful answer is not "none" but "these, if you say so".
  // Telling staff the base stops a number by itself would be a lie as things
  // stand, and a list of candidates is what a decision gets made on.
  const waiting = blocking ? [] : repo.runsAtOrOver(limit);
  const wouldBe =
    waiting.length === 0
      ? ''
      : [
          '',
          `*Nobody is being stopped, but ${waiting.length} number${waiting.length === 1 ? ' has' : 's have'} ${limit} or more in a row:*`,
          ...waiting
            .slice(0, 10)
            .map((w) =>
              [
                `*${w.phone}*${w.name ? ` — ${w.name}` : ''} — ${w.jobs.length} in a row`,
                `   ${w.jobs.slice(0, 5).join(', ')}`,
              ].join(chr10),
            ),
          waiting.length > 10 ? `…and ${waiting.length - 10} more.` : '',
        ]
          .filter((l) => l !== '')
          .join(chr10 + chr10);

  if (stopped.length === 0) {
    const how = blocking
      ? `The base stops one by itself after ${limit} jobs in a row that were never ` +
        'delivered — nobody at the door, or the customer cancelling. A delivered job ' +
        'clears the run.'
      : 'The base is *not* stopping anybody by itself at the moment — that is switched ' +
        'off, and only a `block` typed by one of you stops a number. The runs below are ' +
        'counted all the same, so they are here to look at whenever you want to turn it on.';
    return (
      'No numbers are blocked.\n\n' +
      how +
      '\n\nNothing of the shop\'s own is ever stopped: staff, associates ' +
      'and the outlets are left alone.' +
      (wouldBe ? chr10 + wouldBe : '')
    );
  }

  const lines = stopped.map((b) => {
    const run = repo.undeliveredRun(b.phone).jobs;
    const noShows = repo.noShowCount(b.phone);
    return [
      `*${b.phone}*${b.name ? ` — ${b.name}` : ''}`,
      `   ${b.reason}`,
      run.length > 0 ? `   still undelivered: ${run.join(', ')}` : '   run is clear now',
      `   empty doors in all: ${noShows}`,
      `   \`unblock ${b.phone}\` to let it book again`,
    ].join(chr10);
  });

  const heading = blocking
    ? `🛑 *${stopped.length} number${stopped.length === 1 ? '' : 's'} blocked*`
    : `🛑 *${stopped.length} number${stopped.length === 1 ? '' : 's'} blocked*` +
      chr10 +
      '_stopped by hand — the base is not stopping anybody by itself_';

  return [heading, '', lines.join(chr10 + chr10)].join(chr10) + (wouldBe ? chr10 + wouldBe : '');
}

const HELP = [
  '*Staff commands*',
  '',
  '`orders` — list open orders',
  '`7 confirmed` — accept order 7',
  '`ORD-00007 ready` — food is up, a delivery associate is sent',
  '`ORD-00007 uplifted` — note the time it left you; nothing else happens',
  '`7 on the way` — dispatch, customer is told',
  '`7 delivered` — close it, customer is told',
  '`7 cancel` — cancel it',
  '`7` — show one order',
  '',
  '`wanted` — what customers asked for and we did not have',
  '`ignored` — what the opening menu was sent back to, when a customer got it twice',
  '`questions` — what customers asked that has no answer written down',
  '`streets` — streets customers asked about that we cannot place',
  '`returns` — cars coming free out of town, and when',
  '`street Garnet Street = Kitty` — tell the base where a street is',
  '',
  '`where` — where the delivery associates are',
  '`where <name>` — ask one of them for a fresh pin',
  '`zones` — where the work is, against where the people are',
  '`stand <name> <place>` — the place an associate works from',
  '`change number <name> <new number>` — they have a new SIM',
  '',
  '`blocked` — stopped numbers, and the runs the base is only watching',
  '`block 592 600 1234 <why>` — stop one by hand',
  '`unblock 592 600 1234` — let it book again',
  '',
  '`ratings` — what customers thought of it',
  '`cash` — what each associate collected today',
  '`7 history` — everything that happened to order 7',
  '`backup` — the trading record, sent to you here',
  '',
  'Send a photo captioned `photo VEG-001` to give a product its picture',
  '',
  '`outlets` — the restaurants on the system',
  'Send a photo of a menu to add one (`new outlet` for how)',
  '',
  'Job numbers work as `7`, `ORD-7`, `TXI-7` or the whole thing — only the digits are read.',
].join('\n');

/**
 * The unmet-demand report.
 *
 * The one thing a shop cannot read off its own till roll: what people came in
 * for and left without. Ranked by how many different people asked, because that
 * is the number that justifies buying stock — one person asking six times is a
 * search problem, six people asking once each is a shelf.
 */
function demandReport(days: number): string {
  const misses = repo.topSearchMisses(days, 15);
  const window = days === 1 ? 'today' : `the last ${days} days`;

  if (misses.length === 0) {
    return `Nothing came up empty in ${window}. Either the catalogue is covering it or nobody has asked.`;
  }

  const lines = misses.map((m) => {
    const who = m.people === 1 ? '1 person' : `${m.people} people`;
    const repeats = m.times > m.people ? `, ${m.times} times` : '';
    return `• *${m.example}* — ${who}${repeats}`;
  });

  return [
    `*Asked for, not in stock* — ${window}`,
    '',
    ...lines,
    '',
    `${repo.searchMissCount(days)} empty search(es) in total.`,
    'Ranked by how many different people asked.',
  ].join('\n');
}

/**
 * What the opening screen was sent back to.
 *
 * The companion to `demandReport`, and the same kind of reading: the thing
 * the shop cannot see from its own records, because every one of these is a
 * conversation that produced no order to look at. A customer who sends
 * something the menu cannot act on gets the menu again, word for word, and
 * the only trace is this.
 *
 * Here to settle an argument rather than to decorate the help. Two fixes
 * were proposed for the opening screen off nothing but reasoning — say what
 * was not understood, or carry the message forward into the service — and
 * neither could be justified without knowing whether this happens four times
 * a month or four hundred. The phrases themselves say which one is right: if
 * they read "how much to linden" the message should be carried forward, and
 * if they read "9" and "ok" the screen should say what it wants.
 */
function stuckReport(days: number): string {
  const stuck = repo.topMenuMisses(days, 15);
  const window = days === 1 ? 'today' : `the last ${days} days`;

  if (stuck.length === 0) {
    return (
      `Nobody got the menu twice in ${window}. Everything that arrived either ` +
      `answered it or named a service.`
    );
  }

  const lines = stuck.map((m) => {
    const who = m.people === 1 ? '1 person' : `${m.people} people`;
    const repeats = m.times > m.people ? `, ${m.times} times` : '';
    return `• *${m.example}* — ${who}${repeats}`;
  });

  return [
    `*Got the menu instead of an answer* — ${window}`,
    '',
    ...lines,
    '',
    `${repo.menuMissCount(days)} message(s) from ${repo.menuMissPeople(days)} ` +
      `person(s) in total.`,
    'Ranked by how many different people sent it.',
  ].join('\n');
}

/** What customers asked that `data/knowledge.md` has no answer to yet. */
function questionsReport(days: number): string {
  const asked = repo.unansweredQuestions(days, 15);
  const window = days === 1 ? 'today' : `the last ${days} days`;
  if (asked.length === 0) return `Every question in ${window} had an answer written down.`;

  return [
    `*Asked, with no answer written down* — ${window}`,
    '',
    ...asked.map((q) => {
      const who = q.people === 1 ? '1 person' : `${q.people} people`;
      return `• *${q.example}* — ${who}${q.times > q.people ? `, ${q.times} times` : ''}`;
    }),
    '',
    `${repo.unansweredCount(days)} in total. Add the answer to data/knowledge.md.`,
  ].join('\n');
}

const describe = (o: repo.OrderRecord): string =>
  [
    `*${o.orderNo}* — ${STATUS_LABEL[o.status]}`,
    ...o.items.map((i) => `${i.qty} x ${i.name}`),
    `Total ${money(o.total)}`,
    [o.customerName, o.address].filter(Boolean).join(', '),
    `📞 +${o.contactPhone || o.phone}`,
    // The maps link rather than coordinates: a dispatcher reading a queue of
    // ten orders needs something tappable, not two numbers to copy out. The
    // distance comes with it, which is what decides what the delivery associate takes next.
    o.location
      ? describePin(
          o.location,
          rangeWorthSaying(o.location, config.store.serviceArea, servedPin(o.location)),
        )
      : '⚠️ no location pin',
    ...(o.deliveryNote ? [`Note: ${o.deliveryNote}`] : []),
    // Durations, not clock times: nobody reads "ready 13:41, uplifted 13:58"
    // and subtracts. The gap is the thing - one says how fast the kitchen is,
    // the other how long the food sat waiting for somebody to come.
    ...carriedBy(o),
    ...timings(o),
  ].join('\n');

/**
 * How long each leg took, in the words a dispatcher would use.
 *
 * Only the legs that have happened. An order still being prepared has nothing
 * to say about how long it waited, and a line reading "waited 0 min" invites
 * somebody to believe it.
 */
/**
 * Who took it: name, number and vehicle, in that order.
 *
 * Read from the order rather than the directory, so it answers who carried
 * THIS one - not who is driving that van today.
 */
function carriedBy(o: repo.OrderRecord): string[] {
  if (!o.driverPhone) return [];
  const who = [o.driverName, `+${o.driverPhone}`, o.driverVehicle].filter(Boolean).join(' · ');
  return [`🛵 ${who}`];
}

function timings(o: repo.OrderRecord): string[] {
  const mins = (from: string, to: string): number | null => {
    if (!from || !to) return null;
    const gap = (new Date(to).getTime() - new Date(from).getTime()) / 60_000;
    return Number.isFinite(gap) && gap >= 0 ? Math.round(gap) : null;
  };

  const prep = mins(o.placedAt, o.readyAt);
  const wait = mins(o.readyAt, o.upliftedAt);
  const out: string[] = [];
  if (prep !== null) out.push(`Ready ${prep} min after ordering`);
  if (wait !== null) out.push(`Uplifted ${wait} min after that`);
  // Still sitting there: the number that matters most is the one still running.
  else if (o.readyAt && o.status === 'ready') {
    const since = mins(o.readyAt, new Date().toISOString());
    if (since !== null) out.push(`Waiting ${since} min for a delivery associate`);
  }
  return out;
}


/**
 * Turns "cancel" into a reason before anything is cancelled.
 *
 * A bare cancel is answered with buttons rather than acted on: the reason is
 * the whole value of the record, and it cannot be recovered afterwards by
 * asking somebody what they were thinking an hour ago. A reason given in the
 * same message — tapped or typed — goes straight through.
 *
 * Returns the buttons to send back, or null when there is a reason to act on.
 */
function askWhyCancelled(
  order: repo.OrderRecord,
  text: string,
  audience: Audience,
): OutboundMessage[] | null {
  if (findCancelReason(text)) return null;

  // A typed reason the list does not know: "7 cancel the goat spoil".
  const freeText = text.replace(/(?:ord[-\s]?)?0*\d{1,6}/i, '').replace(/\bcancel(led)?\b/i, '').trim();
  if (freeText.length >= 4) return null;

  return [
    {
      kind: 'buttons',
      text: `Why is ${order.orderNo} being cancelled?

Tap one, or type the reason — the customer is told what it was.`,
      buttons: cancelButtons(order.orderNo, audience),
    },
  ];
}

/** The reason as it will be recorded, from a tap or from typed words. */
function cancellationReason(order: repo.OrderRecord, text: string): string {
  const known = findCancelReason(text);
  if (known) return known.internal;
  return (
    text
      .replace(/(?:ord[-\s]?)?0*\d{1,6}/i, '')
      .replace(/\bcancel(led)?\b/i, '')
      .trim()
      .slice(0, 200) || 'No reason given'
  );
}

/** Never throws — a staff member always gets a readable answer. */
export async function handleStaffMessage(
  text: string,
  phone = '',
  image?: IncomingImage,
  location?: LocationPin,
): Promise<OutboundMessage[]> {
  const reply = (t: string): OutboundMessage[] => [{ kind: 'text', text: t }];
  const trimmed = text.trim();

  // The same question, for whoever is running the base: they are the one on
  // the telephone to a passenger asking what a trip costs.
  {
    const answered = fareAnswerFor(phone, trimmed);
    if (answered) return reply(answered);
  }

  // Where a car is going to be, and when. The emptiest part of the day: a
  // trip to Moleson Creek is three hours out and three hours back with
  // nobody in the car, and nobody is based past Mahaicony to take the
  // return.
  if (/^(returns?|coming free|empty legs?)$/i.test(trimmed)) {
    const due = repo.returnLegsOpen();
    if (due.length === 0) {
      return reply('🚕 No cars are out on a long trip, so nothing is coming free out of town.');
    }
    const clock = (iso: string): string =>
      new Date(iso).toLocaleTimeString('en-GB', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: config.store.timezone,
      });
    return reply(
      [
        `🚕 *${due.length} car(s) coming free out of town*`,
        '',
        ...due.map((leg) => {
          const who = leg.driverPhone ? repo.getAssociate(leg.driverPhone) : null;
          return (
            `• *${leg.place}* about ${clock(leg.freeAt)} — ${leg.orderNo}` +
            `${who?.name ? `, ${who.name}` : ''}` +
            `${leg.claimedBy ? ' (spoken for)' : ''}`
          );
        }),
        '',
        'A passenger out that way is told about these instead of being told nobody is on duty.',
      ].join(chr10),
    );
  }

  {
    const answered = streetCommandFor(trimmed);
    if (answered) return reply(answered);
  }

  // A photograph from a staff member is a menu being onboarded, unless the
  // caption says which product it is of.
  //
  // The caption is the whole disambiguation, and it has to be, because the two
  // are indistinguishable otherwise: a picture of a laminated menu and a
  // picture of a bag of rice are both just a photo from the base's own number.
  // "photo VEG-001" is six characters and removes the guess entirely.
  if (image) {
    const forProduct = /^(?:photo|pic|picture|image)\s+([A-Za-z0-9][A-Za-z0-9._-]*)\s*$/i.exec(trimmed);
    if (forProduct) return reply(saveProductPhoto(forProduct[1]!, image));
    return handleMenuPhoto(phone, image);
  }

  // A pin from a staff member is where a delivery associate collects — they are standing
  // outside the restaurant, which is the whole reason this happens on a phone.
  if (location) return handleStaffPin(phone, location);

  if (/^(help|\?|commands)$/i.test(trimmed)) return reply(HELP);

  if (isOnboardingCommand(trimmed)) return handleOnboardingCommand(phone, trimmed);

  // An associate who has changed their telephone number.
  //
  // Spelled "change number" rather than "number", which a kitchen already uses
  // to set its own WhatsApp - and which is matched at the start of a message,
  // so the two would collide.
  //
  // Staff only, like everything in this handler. An associate able to move
  // their own identity onto another number is an associate able to walk off
  // with somebody else's takings.
  // Any digit-led tail, however short. Demanding a plausible length here sent
  // "change number Rider Two 12345" to the order parser, which answered "no
  // order 12345" - a reply about something the dispatcher never mentioned.
  // The command takes the message, then says what is wrong with it.
  const changed = trimmed.match(/^change\s*number\s+(.+?)\s+([\d][\d\s+()-]*)$/i);
  if (changed) {
    const named = (changed[1] ?? '').trim();
    const to = (changed[2] ?? '').replace(/[^0-9]/g, '');

    // By name or by their old number, because a dispatcher knows the person
    // and may not have the digits to hand.
    const digits = named.replace(/[^0-9]/g, '');
    const from =
      digits.length >= 6 ? digits : (repo.findAssociateByName(named)?.phone ?? '');

    if (!from) {
      return reply(
        `No delivery associate matching "${named}". Send \`where\` to see them all, or give their old number.`,
      );
    }

    const result = repo.moveAssociateNumber(from, to);
    if (!result.moved) return reply(`Nothing changed. ${result.reason}`);

    return reply(
      [
        `🔄 ${result.name || `+${result.from}`} is now on +${result.to}.`,
        '',
        `Moved: ${result.shifts} shift${result.shifts === 1 ? '' : 's'}, ` +
          `${result.deliveries} deliver${result.deliveries === 1 ? 'y' : 'ies'}` +
          `${result.takings > 0 ? `, ${money(result.takings)} in today's takings` : ''}.`,
        '',
        // The records are only half of it: which numbers reach the base at all
        // is a setting on the host, and this cannot change that.
        `⚠️ Add +${result.to} to ASSOCIATES on Render and remove +${result.from}, or they still cannot message the base.`,
      ].join(chr10),
    );
  }

  // What the associates are holding in cash.
  if (/^(cash|takings|money)$/i.test(trimmed)) return reply(cashReport());

  // Everything that happened to one order, in order.
  //
  // The order row says where a thing ended; this says how it got there - who
  // accepted it, who uplifted it, who it was handed to, who closed it and
  // whether the code was verified. On a phone, because that is where the
  // shop is, and reading a CSV at a counter is not a thing anybody does.
  const trail = trimmed.match(/^(?:ord[-\s]?)?0*(\d{1,6})\s+(?:history|trail|log)$/i);
  if (trail) {
    const order = repo.findOrder(trail[1] ?? '');
    if (!order) return reply(`No order ${trail[1]}.`);
    const events = repo.orderHistory(order.orderNo);
    if (events.length === 0) {
      return reply(
        `${order.orderNo} has no history recorded. Orders placed before the trail existed have none.`,
      );
    }
    return reply(
      [
        `📜 *${order.orderNo}* — ${events.length} event${events.length === 1 ? '' : 's'}`,
        '',
        ...events.map((e) => {
          const when = new Date(e.at).toLocaleString('en-GB', {
            timeZone: config.store.timezone,
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
          const who = e.actorName || (e.actor ? `+${e.actor}` : '');
          return `${when} — *${e.event}*${who ? ` by ${who}` : ''}${e.detail ? ` (${e.detail})` : ''}`;
        }),
      ].join(chr10),
    );
  }

  // A copy of the trading record, to this phone, now.
  //
  // Pull as well as push: the daily push can only reach somebody who has
  // written to this number in the last 24 hours, and the one person who is
  // certainly inside that window is whoever just typed this.
  if (/^(backup|back\s*up|export)$/i.test(trimmed)) {
    const { sendOffsiteCopy } = await import('./backup.ts');
    const result = await sendOffsiteCopy(phone);
    return reply(
      result === 'sent'
        ? 'Sending it now — two files. Save them somewhere off your phone as well.'
        : 'Could not send the files. Check the logs on Render.',
    );
  }

  // Where everyone is, and a way to ask one of them for a fresh pin.
  if (/^(where|associates|drivers|riders)$/i.test(trimmed)) {
    return reply(await describeAssociates());
  }

  // THE NUMBERS THE BASE HAS STOPPED, which is the review list. A block that
  // nobody can see is a customer lost in silence, so the first thing this
  // feature owes staff is a way to look at it.
  if (/^(blocked|blocks|block\s*list|review)$/i.test(trimmed)) {
    return reply(blockedReport());
  }

  // `block 592 600 1234 ringing the kitchen for fun`
  const blockAsked = /^block\s+([0-9][0-9\s-]{5,})(?:\s+(.*))?$/i.exec(trimmed);
  if (blockAsked) {
    const number = (blockAsked[1] ?? '').replace(/[^0-9]/g, '');
    const why = (blockAsked[2] ?? '').trim() || 'blocked by staff';
    if (repo.isShopNumber(number)) {
      return reply(`${number} is one of ours — staff, an associate or an outlet. Not blocking it.`);
    }
    repo.setBlocked(number, why);
    return reply(`🛑 Blocked *${number}*. Reason on file: ${why}.\n\nLift it with \`unblock ${number}\`.`);
  }

  // `unblock 592 600 1234` - a person undoing what arithmetic or a person did.
  const unblockAsked = /^(?:un\s*block|clear|allow)\s+([0-9][0-9\s-]{5,})$/i.exec(trimmed);
  if (unblockAsked) {
    const number = (unblockAsked[1] ?? '').replace(/[^0-9]/g, '');
    const was = repo.blockReason(number);
    if (!was) return reply(`*${number}* is not blocked.`);
    repo.setBlocked(number, '');
    return reply(
      `✅ *${number}* can book again, with a clean slate. It was stopped for: ${was}.\n\n` +
        'The jobs behind it no longer count against it, so it has three fresh chances ' +
        'before the base stops it again.',
    );
  }

  // What customers thought of it.
  if (/^(ratings?|stars|feedback|reviews?)$/i.test(trimmed)) {
    const { ratingsReport } = await import('./ratings.ts');
    return reply(ratingsReport(30));
  }

  // Where the work is, against where the people are.
  if (/^(zones?|coverage|cover)$/i.test(trimmed)) {
    const { coverageReport } = await import('./coverage.ts');
    const days = Number(trimmed.match(/(\d+)/)?.[1] ?? 30);
    return reply(coverageReport(days > 0 ? days : 30));
  }

  // Where one associate works from, which is what the report above counts.
  //
  // Called a STAND, the way a taxi stand is where a car waits its turn,
  // because "the base" is now the whole operation — the thing that
  // dispatches. One word for two things is the sort of ambiguity that bites
  // a year later. `base` still works and always will: nobody should be told
  // "I don't understand" for a word that worked yesterday.
  //
  // The place is checked against the tariff before it is saved. A stand the
  // tariff does not recognise would simply never appear in the report, and
  // the base would be left believing a coast was covered.
  const basing = trimmed.match(/^(?:stand|base)\s+(.+)$/i);
  if (basing) {
    const { findZone } = await import('./zones.ts');
    const rest = (basing[1] ?? '').trim();

    // "stand Wayne Diamond" has to be read without being told where the name
    // ends and the place begins, and both halves can be two words: Mon Repos,
    // Land of Canaan, Mark Anthony. So every split is tried, longest place
    // first, and the one taken is the one where BOTH halves are real - a
    // person in the directory and a place in the tariff.
    //
    // "stand Wayne at Mon Repos" is read first, because somebody who writes it
    // that way has said where the join is and should not be second-guessed.
    const splits: [string, string][] = [];
    const spoken = rest.match(/^(.+?)\s+(?:at|in|from)\s+(.+)$/i);
    if (spoken) splits.push([spoken[1]!.trim(), spoken[2]!.trim()]);
    const words = rest.split(/\s+/);
    for (let take = words.length - 1; take >= 1; take -= 1) {
      splits.push([words.slice(0, take).join(' '), words.slice(take).join(' ')]);
    }

    let named = splits[0]?.[0] ?? rest;
    let place = splits[0]?.[1] ?? '';
    let match = '';
    for (const [who, where] of splits) {
      const candidate = findAssociate(who);
      if (!candidate) continue;
      const clearing = /^(none|nowhere|clear|off)$/i.test(where);
      if (!clearing && findZone(where).kind === 'unknown') {
        // The person is real and the place is not. Keep it as the best guess
        // so the refusal below names the place they actually typed.
        if (!match) [named, place, match] = [who, where, candidate];
        continue;
      }
      [named, place, match] = [who, where, candidate];
      break;
    }
    if (!match) {
      return reply(`No delivery associate matching "${named}". Send \`where\` to see them all.`);
    }

    if (/^(none|nowhere|clear|off)$/i.test(place)) {
      repo.setAssociateBase(match, '');
      const who = repo.getAssociate(match);
      return reply(`${who?.name || `+${match}`} works out of town again — no stand.`);
    }

    const found = findZone(place);
    if (found.kind === 'ambiguous') {
      return reply(
        [
          `"${place}" could be ${found.candidates.map((c) => c.place).join(' or ')}.`,
          'Say which one.',
        ].join(chr10),
      );
    }
    if (found.kind !== 'found') {
      return reply(
        `"${place}" is not in the delivery tariff, so nothing could count jobs there. Use a place from data/delivery-zones.csv.`,
      );
    }

    repo.setAssociateBase(match, found.match.place);
    const who = repo.getAssociate(match);
    return reply(
      `${who?.name || `+${match}`} works from *${found.match.place}* (${found.match.zone}). Send \`zones\` to see what that covers.`,
    );
  }

  const asking = trimmed.match(/^where\s+(.+)$/i);
  if (asking) {
    const named = (asking[1] ?? '').trim();
    const match = findAssociate(named);

    if (!match) return reply(`No delivery associate matching "${named}". Send \`where\` to see them all.`);

    const who = repo.getAssociate(match);
    // A request they can answer with one tap, rather than a message asking
    // somebody riding a bike to type an address.
    const sent = await sendLocationRequest(
      match,
      'The base is asking where you are. Tap below to send your location.',
    );
    return reply(
      sent
        ? `Asked ${who?.name || `+${match}`} to share their location. It will show in \`where\` when they do.`
        : `Could not reach ${who?.name || `+${match}`} — ring them.`,
    );
  }

  if (/^outlets$/i.test(trimmed)) {
    const outlets = repo.listOutlets();
    if (outlets.length === 0) {
      return reply(`No restaurants yet.

${ONBOARDING_HELP}`);
    }
    return reply(
      [
        `*${outlets.length} outlet(s)*`,
        '',
        ...outlets.map((o) =>
          [
            `*${o.code}* ${o.name}${o.accepting ? '' : ' — _paused_'}`,
            `  ${o.hours || '⚠️ no hours set'}`,
            `  ${o.whatsapp ? `kitchen +${o.whatsapp}` : '⚠️ no kitchen number'}`,
            `  ${o.pickupLat !== null ? 'pin set' : '⚠️ no pickup pin'}`,
          ].join('\n'),
        ),
      ].join('\n\n'),
    );
  }

  if (/^(orders|open|queue|list)$/i.test(trimmed)) {
    const open = repo.openOrders(10);
    if (open.length === 0) return reply('No open orders. 🎉');
    return reply(
      [`*${open.length} open order(s)*`, ...open.map(describe)].join('\n\n') +
        '\n\nReply e.g. `7 on the way`.',
    );
  }

  // Before the order-number match below, which would otherwise read the day
  // count in "wanted 7" as order 7.
  const demand = trimmed.match(/^(?:wanted|demand|misses|missing)(?:\s+(\d{1,3}))?$/i);
  if (demand) {
    const days = Math.min(Math.max(Number(demand[1] ?? 30), 1), 365);
    return reply(demandReport(days));
  }

  // Above the order-number match for the same reason `wanted` is: the day
  // count in "ignored 7" must not be read as order 7.
  const stuck = trimmed.match(/^(?:ignored|stuck|menu\s*misses)(?:\s+(\d{1,3}))?$/i);
  if (stuck) {
    const days = Math.min(Math.max(Number(stuck[1] ?? 30), 1), 365);
    return reply(stuckReport(days));
  }

  const questions = trimmed.match(/^(?:questions|unanswered)(?:\s+(\d{1,3}))?$/i);
  if (questions) {
    const days = Math.min(Math.max(Number(questions[1] ?? 30), 1), 365);
    return reply(questionsReport(days));
  }

  const orderRef = trimmed.match(/(?:ord[-\s]?)?0*(\d{1,6})/i);
  if (!orderRef) {
    return reply(`Didn't catch an order number there.\n\n${HELP}`);
  }

  const order = repo.findOrder(orderRef[1] ?? '');
  if (!order) return reply(`No order ${orderRef[1]}. Send \`orders\` to see what's open.`);

  // A named reason is itself a cancellation: tapping "7 sold out" must cancel,
  // not print the order. A status word still wins, so "7 delivered, delivery associate was
  // busy" is a delivery rather than a cancellation.
  const matchedStatus = STATUS_WORDS.find(([pattern]) => pattern.test(trimmed));
  const matched: [RegExp, repo.OrderStatus] | undefined =
    matchedStatus ?? (findCancelReason(trimmed) ? [/./, 'cancelled'] : undefined);

  if (!matched) {
    // Looking one order up is usually the delivery associate about to drive to it, so the
    // pin follows as a map card. The open-orders list deliberately does not do
    // this: ten map cards in a row is unreadable.
    const card: OutboundMessage[] = order.location
      ? [{ kind: 'location', text: '', pin: order.location }]
      : [];
    return [{ kind: 'text', text: describe(order) }, ...card];
  }

  const status = matched[1];

  if (status === 'cancelled' && order.status !== 'cancelled') {
    const ask = askWhyCancelled(order, trimmed, 'staff');
    if (ask) return ask;
    repo.setCancelReason(order.orderNo, cancellationReason(order, trimmed), 'staff');
  }

  if (order.status === status) {
    return reply(`${order.orderNo} is already ${STATUS_LABEL[status]}.`);
  }

  // Accepting an order is the base's own act to perform, and only for its own
  // shops. A kitchen is somebody else's business: the desk saying "confirmed"
  // on their behalf tells the customer a restaurant has taken an order it may
  // not have seen, and the customer believes it because it came from us.
  //
  // Refused rather than hidden. Taking Confirm off the card is not enough on
  // its own — a reply button never expires, so a tap on this morning's alert
  // still arrives this evening, and the card is where somebody taps without
  // reading. The check has to be here, where the status actually moves.
  //
  // There is still a way through, because a kitchen that cannot be reached by
  // WhatsApp is often reachable by telephone, and an order nobody can move is
  // worse than one accepted on the phone. It just has to be said deliberately.
  if (
    status === 'confirmed' &&
    order.kind === 'restaurant' &&
    order.outlet &&
    !/\banyway\b/i.test(trimmed)
  ) {
    return reply(
      [
        `${order.orderNo} is ${order.outlet.name}'s to accept.`,
        '',
        'They have the order and their own *Confirm* button. Confirming here would tell the customer the kitchen has taken it, which only the kitchen knows.',
        '',
        `If you have rung them and they have said yes, send \`${String(Number(order.orderNo.replace(/[^0-9]/g, '')))} confirm anyway\`.`,
      ].join(chr10),
    );
  }

  const { body } = await applyStatus(order, status, 'staff', phone, trimmed);
  const actions = nextActions(order.orderNo, status, 'staff', {
    outletConfirms: order.kind === 'restaurant' && order.outlet !== null,
  });
  return actions.length > 0 ? [{ kind: 'buttons', text: body, buttons: actions }] : reply(body);
}

/* ------------------------------------------------------------------ outlets */

const OUTLET_HELP = [
  '*Kitchen commands*',
  '',
  '`orders` — orders waiting on you',
  '`where` — where your deliveries have got to',
  '`2907` — or the four digits you forwarded, for that one',
  '`7 confirm` — accept order 7',
  '`ORD-00007 ready` — food is up, a delivery associate is sent',
  '`7 cancel` — you cannot make it',
  '',
  '*An order you took on the telephone*',
  '',
  '`delivery` / `pickup` — one word, and I will ask for what the job needs',
  '',
  '`deliver 592 600 1234 for Sharon, 12 Lamaha Street, Queenstown, 4500`',
  '`2 chicken roti and a soda`',
  '    — number, address, what the meal costs, and on a second line what is',
  '      in the bag. `for <name>` and the second line are both optional, but',
  '      the associate has nothing to ask for at the door without them.',
  '      The associate collects the meal and the delivery charge at the door',
  '      and hands you the meal money.',
  '',
  '`pause` — stop new orders coming',
  '`open` — start taking them again. "We are open" does the same',
  '`sold out <SKU>` / `back <SKU>` — one dish off and on the menu',
  '*A photo of a dish* — send the picture with the dish name as the',
  '    caption: `photo grilled salmon`. It goes straight on your menu',
  '    page. Send a better one any time and it replaces the old one.',
  '',
  '`price snapper stew 2800` — change what a dish costs. The name works,',
  '    or the code. I read it back first,',
  '    and nothing moves until you send `yes`. Your price then stands:',
  '    the menu page and the chat both use it, and an import cannot',
  '    overwrite it.',
].join('\n');

/**
 * Which opening this restaurant gets: the day's greeting, or a short one.
 *
 * ASKING AND MARKING ARE ONE CALL on both counters, because two steps invite a
 * road that opens and forgets to write it down - and then every request of the
 * evening is a first one, read the same sentence.
 */
function whichOpening(outlet: repo.Outlet): { greeting?: number; again?: number } {
  const nth = repo.greetingDueToday(outlet.id);
  return nth >= 1 ? { greeting: nth } : { again: repo.nextAgainLine(outlet.id) };
}

/**
 * A kitchen command, which beats an open question every time.
 *
 * A kitchen half way through booking a delivery that types `pause` means
 * `pause`. The question can wait; a kitchen that has run out of chicken
 * cannot. So every command keeps its meaning and only a message NOTHING else
 * claimed is read as the answer to what was asked.
 *
 * A BARE FIGURE IS NOT ON THIS LIST, and that is a deliberate trade. `4500`
 * is both a plausible order number and the answer to "what does the meal
 * cost?", and the base has just asked the question - so while it is open, the
 * figure is the price. An order is still reached the way the help text shows,
 * with something to do to it: `7 confirm`, `ORD-00007 ready`, or `orders` for
 * the list. The ambiguity lasts exactly one message, because answering closes
 * the question.
 */
function isAKitchenCommand(said: string): boolean {
  const t = String(said ?? '').trim();
  if (!t) return false;
  return (
    /^(help|\?|commands)$/i.test(t) ||
    /^(pause|busy|stop)$/i.test(t) ||
    /^(open|resume|unpause)$/i.test(t) ||
    saysItIsOpen(t) ||
    /^(orders|queue|list)$/i.test(t) ||
    /^(sold\s*out|out|finished|done)\s+[A-Za-z0-9-]+$/i.test(t) ||
    /^(back|available|on)\s*[A-Za-z0-9-]*$/i.test(t) ||
    /\b(confirm|ready|cancel|handover|handed\s*over|uplift(?:ed)?|gone|left|picked\s*up|collected)\b/i.test(t)
  );
}

/**
 * A restaurant texting the base number about its own orders.
 *
 * Everything here is scoped to that outlet. An outlet must not be able to see,
 * move or cancel another kitchen's order, and it never gets the customer's
 * address or number — only what to cook.
 */
/**
 * Words that make a field a PLACE whatever else it looks like.
 *
 * A street name prices as nowhere, exactly as a person's name does - "Lamaha
 * Street" is no more a priceable end on its own than "Shawn Jacobs" is - so
 * the price book alone cannot tell the two apart. These can.
 */
const STREETY =
  /\b(st|street|rd|road|ave|avenue|dam|backdam|scheme|lot|village|park|gardens?|highway|alley|walk|close|crescent|terrace|housing|embankment|circle|drive|lane|boulevard|block|flat|apt|apartment|building|cross|public)\b/iu;

/**
 * A PRICE CHANGE WAITING ON ITS OWN CONFIRMATION, per kitchen.
 *
 * Held in memory on purpose. It is worth nothing after the reply that asks
 * for it, and a figure nobody confirmed is a figure nobody set - if the
 * base restarts between the two messages the kitchen types it again, which
 * is the right failure for money.
 */
const priceWaiting = new Map<number, { sku: string; name: string; was: number; now: number }>();

/**
 * THE DISH THEY MEAN, BY ITS NAME OR BY ITS CODE.
 *
 * The codes are not printed anywhere Fatima can see. They live in a CSV in
 * this repository, so "price FK-002 2800" asks a cook to hold a column of
 * a spreadsheet in her head while the fish money is on her mind. She knows
 * what the dish is called; that is the thing she actually has.
 *
 * Her own menu only, and never a guess between two dishes: a wrong match
 * here sets the wrong price on the wrong food and nobody finds out until
 * an order comes in cheap. Where more than one dish answers, it asks.
 */
function dishTheyMean(
  outlet: repo.Outlet,
  said: string,
): { item?: repo.Product; several?: repo.Product[] } {
  const fold = (text: string): string =>
    String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/gu, ' ').trim();
  const asked = fold(said);
  if (asked.length < 2) return {};

  const mine = repo.outletMenu(outlet.id);
  const byCode = mine.find((p) => fold(p.sku) === asked);
  if (byCode) return { item: byCode };

  // Narrowest first: the whole name, then the start of it, then anywhere
  // inside it. "snapper" finds Snapper Stew; "stew" would too, and if a
  // second stew is ever added it asks instead of choosing.
  // The last tier takes the words in ANY ORDER and with gaps between them,
  // because "chicken stir fry" is how a cook says "Chicken & Walnut Stir
  // Fry" and no amount of substring matching will find it.
  const words = asked.split(' ').filter(Boolean);
  for (const matching of [
    mine.filter((p) => fold(p.name) === asked),
    mine.filter((p) => fold(p.name).startsWith(asked)),
    mine.filter((p) => fold(p.name).includes(asked)),
    mine.filter((p) => {
      const has = fold(p.name).split(' ');
      return words.every((w) => has.some((h) => h === w || h.startsWith(w)));
    }),
  ]) {
    if (matching.length === 1) return { item: matching[0] };
    if (matching.length > 1) return { several: matching };
  }
  return {};
}

/**
 * WHAT TO SAY WHEN A DISH NAME MATCHES NOTHING - a few, not all of them.
 *
 * This listed the whole menu. Measured on Back Yard's 57 dishes: 2,800
 * characters, a wall of text on a phone, and close enough to WhatsApp's
 * 4,096-character ceiling that a larger kitchen's list would be cut off or
 * refused outright. It read fine when the only kitchen on the base had
 * five dishes, which is exactly how a fault like this survives.
 *
 * So: the nearest few by the words they actually typed, a count of the
 * rest, and a link to their own menu page, which is the right place to
 * read fifty-seven of anything.
 */
function herDishes(outlet: repo.Outlet, like = ''): string {
  const fold = (t: string): string =>
    String(t ?? '').toLowerCase().replace(/[^a-z0-9]+/gu, ' ').trim();
  const all = repo.outletMenu(outlet.id);
  const words = fold(like).split(' ').filter((w) => w.length >= 3);
  const score = (name: string): number => {
    const n = fold(name);
    return words.reduce((sum, w) => sum + (n.includes(w) ? w.length : 0), 0);
  };

  const near = words.length
    ? all.filter((d) => score(d.name) > 0).sort((a, b) => score(b.name) - score(a.name))
    : [];
  const show = (near.length ? near : all).slice(0, 6);
  const rest = all.length - show.length;

  const link = menuLinkFor(outlet);
  return [
    near.length ? 'Did you mean one of these?' : 'Some of what you have:',
    '',
    ...show.map((d) => `\`${d.sku}\`  ${d.name} — ${money(d.price)}`),
    ...(rest > 0 ? ['', `…and ${rest} more.`] : []),
    ...(link ? ['', `Your whole menu: ${link}`] : []),
  ].join(chr10);
}

export async function handleOutletMessage(
  outlet: repo.Outlet,
  text: string,
  image?: IncomingImage,
): Promise<OutboundMessage[]> {
  const reply = (t: string): OutboundMessage[] => [{ kind: 'text', text: t }];
  const trimmed = text.trim();

  // Anything at all from a kitchen reopens WhatsApp's 24-hour window — a
  // tapped template button, a question, a thumbs up. Tickets that could not be
  // delivered while it was shut are handed over now, before the message itself
  // is answered, so a kitchen replying to a nudge gets the order it is about.
  await flushOutletTickets(outlet.id);

  // A PHOTOGRAPH OF A DISH, SENT FROM THE KITCHEN THAT COOKS IT.
  //
  // Read before any other command, because a photo arrives WITH words on
  // it - the caption - and those words name the dish rather than asking
  // for anything. The shop's photo shelf already existed and was reachable
  // only by somebody with a shell on the server: "drop BY-012.jpg in the
  // folder" is not an instruction you can give a cook.
  if (image) {
    const caption = trimmed.replace(/^\s*(?:photo|picture|pic|foto|image)\s*(?:of|for)?\s*[:\-]?\s*/iu, '').trim();
    if (!caption) {
      return reply(
        [
          'Which dish is that a photo of?',
          '',
          'Send it again with the name in the caption, like `photo grilled salmon`.',
        ].join(chr10),
      );
    }
    const { item, several } = dishTheyMean(outlet, caption);
    if (several) {
      return reply(
        [
          `More than one dish answers to "${caption}":`,
          '',
          several.map((d) => `\`${d.sku}\`  ${d.name}`).join(chr10),
          '',
          'Send the photo again with the code, or more of the name.',
        ].join(chr10),
      );
    }
    if (!item) {
      return reply(
        [`No dish called "${caption}" on your menu.`, '', herDishes(outlet, caption)].join(chr10),
      );
    }
    const done = savePhotoFor(item.sku, image);
    if (!done.saved) return reply(`Could not save that photo: ${done.reason}.`);
    const shown = repo.outletMenu(outlet.id).filter((d) => productImageUrl(d.sku, d.imageUrl ?? '') !== '');
    return reply(
      [
        `${done.replaced ? 'Replaced' : 'Saved'} the photo for *${item.name}*.`,
        '',
        'It is on your menu page now.',
        `${shown.length} of your ${repo.outletMenu(outlet.id).length} dishes have a photo.`,
        ...(config.publicBaseUrl
          ? []
          : ['', 'PUBLIC_BASE_URL is not set, so customers cannot see it yet.']),
      ].join(chr10),
    );
  }

  if (/^(help|\?|commands)$/i.test(trimmed)) return reply(OUTLET_HELP);

  // "GOOD MORNING, WE ARE OPEN" IS `open`, said the way people say it. Read
  // before the delivery words, because "we are open for delivery" is a kitchen
  // opening up and not one booking a job.
  if (saysItIsOpen(trimmed, outlet.name)) return reply(openTheKitchen(outlet));

  // THE KITCHEN SCANNING ITS OWN STICKER.
  //
  // Measured before this was written: the restaurant's own number scanning
  // the code on its own wall was answered "Didn't catch an order number",
  // then the whole kitchen help text - because every message from a
  // registered number arrives here and nothing here had heard of a scan.
  //
  // Both forms, because the sticker asks before it acts: the place-only
  // sentence a scan writes, and the sentence the Delivery tap becomes. Only
  // for THIS restaurant: a kitchen holding somebody else's sticker is not
  // somebody to book that other restaurant's jobs, and the code it scanned
  // names a place this shop can simply say back.
  if (trimmed) {
    const { hereScanPlace } = await import('./outlet-qr.ts');
    const { collectAsked, ourOwnWall, upliftPromptFor, asksForAnUplift,
      noteAskedForTheLine } = await import('./outlet-uplift.ts');
    const scanned = collectAsked(trimmed) ?? ourOwnWall(hereScanPlace(trimmed));
    if (scanned) {
      if (scanned.id === outlet.id) {
        // ASKED, so the next message can simply BE the answer.
        noteAskedForTheLine(outlet);
        const { clearUpliftDraft, upliftQuestion } = await import('./outlet-uplift.ts');
        clearUpliftDraft(outlet);
        return reply(upliftQuestion(outlet, 'who', whichOpening(outlet)));
      }
      return reply(
        `That code is on the wall at *${scanned.name}*, not at ${outlet.name}. ` +
          'Scan your own and I will take the order.',
      );
    }

    // THE SAME ASK IN ONE WORD, which is how a kitchen actually asks.
    //
    // `delivery`, `pickup` and `pick-up` were reported; `asksForAnUplift`
    // says why all seven words of that shape are here and why the word opens
    // the ask rather than booking anything. The answer is the scan's own
    // prompt, deliberately: there must be one wording of the line in front of
    // a kitchen, not a second that drifts from it.
    //
    // AFTER THE SCAN AND BEFORE THE BOOKING LINE. A sticker's sentence is
    // more specific than a bare word, and `deliver 592 600 1234, Kitty, 4500`
    // is not a bare word at all - it carries the job and is read below.
    if (asksForAnUplift(trimmed)) {
      noteAskedForTheLine(outlet);
      // ONE THING AT A TIME, from a clean slate. Whatever half-finished job
      // was left on this kitchen's draft belongs to an order that is over:
      // starting the next one on top of it would collect a new number against
      // last night's address.
      const { clearUpliftDraft, upliftQuestion } = await import('./outlet-uplift.ts');
      clearUpliftDraft(outlet);
      // IN FULL ONCE A DAY, short for the rest of the evening. Asking and
      // marking are one call, so there is no road that greets and forgets to
      // write it down - which would make every request of the night a first.
      return reply(upliftQuestion(outlet, 'who', whichOpening(outlet)));
    }
  }

  // A MEAL THE RESTAURANT SOLD OVER ITS OWN TELEPHONE.
  //
  // How it works in Guyana: the customer rings the restaurant, the restaurant
  // cooks it and books an agent to uplift it. The agent collects the meal and
  // the delivery charge together at the door and hands the meal money back to
  // the restaurant afterwards.
  //
  // Everything the job needs is in one line, because a kitchen at seven in
  // the evening will not work through a questionnaire — the same reason
  // `ORD-00007 ready` acts rather than asks. The fee is not negotiated: it is
  // the same flat tariff a delivery and a taxi are priced from, so there is
  // nothing to agree and nothing to confirm.
  //
  //   deliver 592 600 1234, 12 Lamaha Street, Queenstown, 4500
  //
  // Read loosely on purpose. The money is whichever field is only digits, the
  // telephone is whichever holds seven or more of them, and everything left
  // is the address — so the order of the fields does not matter and a kitchen
  // cannot get it wrong by putting the price first.
  // THE ANSWER TO THE QUESTION THE BASE JUST ASKED.
  //
  // Measured: a kitchen that answered the prompt with the plain line was told
  // "No order 592 for A Taste of Guyana Roti Shop & Bakery." The base asked
  // for the line, was given it, and replied about an order number that cannot
  // exist - the bare line fell through to the order-number reader below and
  // the first digits in it looked like one. So the kitchen had to type
  // `deliver` a second time, at the front of the very thing it had been asked
  // for. That is the base not listening to its own question.
  //
  // THE WORD IS PUT BACK RATHER THAN A SECOND READER BEING WRITTEN, and that
  // is the whole point: what the line MEANS is read below, once, by the
  // function that has always read it. A second path to the same job would be
  // two figures at one gate, which is the fault `delivery-place.ts` exists to
  // prevent.
  //
  // A KITCHEN ASKING WHERE ITS DELIVERY HAS GOT TO.
  //
  // Before the booking readers, because that is what was wrong: a cook with a
  // customer on the telephone typed the four digits it had forwarded and was
  // answered "I did not catch a number in that. Who is it for, and what is
  // their number?" - asked to book ANOTHER delivery. `src/outlet-where.ts`
  // holds the whole measurement.
  //
  // It claims only what it can answer: four digits that match a live delivery
  // of this kitchen's, or a question with "where" in it. Everything else falls
  // through untouched, so `pause`, `orders`, `7 confirm`, an order number and
  // the booking line itself are not swallowed by this.
  if (trimmed) {
    const { whereAnswerFor } = await import('./outlet-where.ts');
    const found = whereAnswerFor(outlet, trimmed);
    if (found) return reply(found);
  }

  // `wasAskedForTheLine` and `looksLikeTheLine` say why BOTH gates are
  // needed, and why `pause`, `orders`, `7 confirm` and an order number cannot
  // be swallowed by this.
  const { wasAskedForTheLine, looksLikeTheLine, noteAskedForTheLine } =
    await import('./outlet-uplift.ts');
  const answering =
    trimmed && !/^deliver/i.test(trimmed) && wasAskedForTheLine(outlet) && looksLikeTheLine(trimmed);
  const forBooking = answering ? `deliver ${trimmed}` : trimmed;

  // A WAY OUT OF A HALF-FINISHED ONE. A kitchen that started a delivery for
  // the wrong customer must be able to drop it, or the next number it sends
  // is collected against the last one's address.
  if (/^(cancel|forget it|never mind|nevermind|start again|scrap it)$/i.test(trimmed)) {
    const { clearUpliftDraft, wasAskedForTheLine: wasAsked2 } =
      await import('./outlet-uplift.ts');
    if (wasAsked2(outlet)) {
      clearUpliftDraft(outlet);
      return reply('Dropped it \u2014 nothing booked. Send `delivery` when you are ready.');
    }
  }

  // AN ANSWER TO WHICHEVER QUESTION IS OPEN.
  //
  // `upliftDraftFor` says why this exists: asked for a name, a number and an
  // address the way anybody would write them, the base answered "I cannot
  // price a delivery to *Sharon, 12 Lamaha Street Queenstown*", because the
  // reader tells fields apart by shape and a name on its own looks like a
  // street. One question at a time takes the guessing away.
  //
  // AFTER the whole line, which still books in one go, and after every other
  // kitchen command - a kitchen mid-conversation that types `pause` means
  // `pause`. Only a message nothing else claimed, while a question is open,
  // is read as the answer to it.
  const partial = await import('./outlet-uplift.ts');
  const open = trimmed && !answering && !/^deliver/i.test(trimmed) && wasAskedForTheLine(outlet)
    ? partial.upliftDraftFor(outlet)
    : null;
  const answerable =
    open !== null && open.next !== null && !isAKitchenCommand(trimmed) ? open.next : null;

  // THE ADDRESS IS THE LAST THING ASKED, so answering it books the job. No
  // price is asked for anywhere: this is a delivery, and the delivery charge
  // is the whole of what the associate collects.
  let theLine: string | null = null;
  if (answerable) {
    const took = partial.takeUpliftAnswer(outlet, answerable, trimmed);
    if (!took.ok) return reply(took.why ?? 'Send that again.');
    noteAskedForTheLine(outlet);
    const still = partial.upliftDraftFor(outlet);
    if (still.next !== null) return reply(partial.upliftQuestion(outlet, still.next));
    // Nothing left to ask. The line is written out of the draft and handed to
    // the reader that has always read it, so there is one path to this job.
    theLine = partial.upliftLineFrom(outlet);
    partial.clearUpliftDraft(outlet);
  }

  const asked = (theLine ?? forBooking).match(/^deliver(?:\s+to)?\b([\s\S]+)$/i);
  if (asked) {
    const { priceDelivery } = await import('./delivery-place.ts');
    const { priceableEnd } = await import('./taxi.ts');
    const { toMinorUnits } = await import('./config.ts');

    const isMoney = (f: string): boolean => /^\$?\s*[\d,]+(?:\.\d{1,2})?$/.test(f);
    const digitsIn = (f: string): string => f.replace(/[^0-9]/g, '');

    // WHAT IS IN THE BAG GOES ON A SECOND LINE, and it has to, because it
    // cannot be told apart from an address by looking at it.
    //
    // Everything else on this line is recognised by its SHAPE - the money is
    // digits, the telephone holds seven of them - so the order of the fields
    // does not matter. A description of food has no shape: "2 chicken roti"
    // and "12 Lamaha Street" are both words with a number in front. Another
    // comma field was tried and could not work, because the money is allowed
    // anywhere (`deliver 3000, Kitty, 592 600 9876` is a line this shop
    // already takes), so "after the price" names no position at all.
    //
    // A line break can be got wrong by nobody, needs no marker to remember,
    // and is how a kitchen pastes an order anyway. No second line means no
    // description, exactly as before, so every line that worked still does.
    const saidAll = String(asked[1] ?? '');
    const broke = saidAll.indexOf(chr10);
    const firstLine = broke < 0 ? saidAll : saidAll.slice(0, broke);
    const contents =
      broke < 0
        ? ''
        : saidAll
            .slice(broke + 1)
            .split(chr10)
            .map((l) => l.trim())
            .filter(Boolean)
            .join(', ');

    const written = firstLine
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean);

    // WHO TO ASK FOR AT THE DOOR. `for Sharon` wherever the kitchen puts it:
    // on the end of the number, on the end of the price, or on its own. A
    // village is never called "for" anything, so the marker cannot be
    // mistaken for part of an address - and it is taken off BEFORE the money
    // is looked for, so `4500 for Sharon` is still a price of 4500.
    let recipientName = '';
    const fields: string[] = [];
    for (const field of written) {
      const named = /^(.*?)\bfor\s+(.+)$/i.exec(field);
      if (named && !recipientName) {
        recipientName = (named[2] ?? '').trim();
        const before = (named[1] ?? '').trim();
        if (before) fields.push(before);
        continue;
      }
      fields.push(field);
    }

    // BY INDEX, NOT BY VALUE. Matching on the text dropped both fields of
    // `deliver 4500, Kitty, 4500`, because the address was filtered out for
    // being equal to the money.
    // A TRIFLING FIGURE IS NOT A MEAL PRICE, AND IS STILL PART OF THE ADDRESS.
    //
    // No price is asked for any more - this is a delivery job - so a stray
    // numeric field would otherwise be read as one: `592 600 1234, 14,
    // Queenstown` would put $14 of food on the job and send somebody to
    // collect it at the door. No restaurant delivery in this country costs a
    // hundred dollars, so below that the field is not money.
    //
    // It is decided HERE rather than where the figure is converted, because
    // the address is everything the money and the telephone did not claim: a
    // field rejected further down would be dropped from the line altogether,
    // and `14` is plainly the number of the house.
    const asMeal = (f: string): number =>
      toMinorUnits(Number(f.replace(/[^0-9.]/gu, '')) || 0);
    let moneyAt = -1;
    for (let i = fields.length - 1; i >= 0; i -= 1) {
      // AND A TELEPHONE NUMBER IS NEVER THE MONEY. Measured: with no price on
      // the line at all, `deliver 5926001234, 12 Lamaha Street, Queenstown`
      // had the money scan - which runs first and reads from the end - claim
      // the bare number itself, and the kitchen was told "I have *12 Lamaha
      // Street, Queenstown* and *5926001234* for the meal". It never showed
      // before because a line always ended in a real price, which the scan
      // reached first. A meal of seven figures is not a meal, so six digits
      // is the ceiling on the money and the floor under the telephone.
      const digits = digitsIn(fields[i]!).length;
      if (isMoney(fields[i]!) && digits <= 6 && asMeal(fields[i]!) >= toMinorUnits(100)) {
        moneyAt = i;
        break;
      }
    }
    let phoneAt = -1;
    for (let i = 0; i < fields.length; i += 1) {
      // SEVEN TO FIFTEEN DIGITS, which is a telephone number and not a line
      // somebody forgot the commas in. E.164 stops at fifteen, so a field
      // with more than that is never a number - and without the ceiling,
      // `592 600 1234 12 Lamaha Street Queenstown 4500` typed as one field
      // was read back to the kitchen as "I have the number *592 600 1234 12
      // Lamaha Street Queenstown 4500*", which is nonsense said confidently.
      const howMany = digitsIn(fields[i]!).length;
      if (i !== moneyAt && howMany >= 7 && howMany <= 15) {
        phoneAt = i;
        break;
      }
    }

    const moneyField = moneyAt >= 0 ? fields[moneyAt]! : '';
    const phoneField = phoneAt >= 0 ? fields[phoneAt]! : '';

    // A NAME WRITTEN IN FRONT OF THE NUMBER, which is how a person writes one
    // down off a telephone call.
    //
    // MEASURED FAULT. Asked for the recipient's name, number and address the
    // way anybody would list them - `deliver Sharon, 592 600 1234, 12 Lamaha
    // Street Queenstown, 4500` - the base answered "I cannot price a delivery
    // to *Sharon, 12 Lamaha Street Queenstown*". Everything that was not the
    // money or the telephone became the address, so the name joined the
    // street and the job died on a place that does not exist. `for Sharon`
    // worked and nothing else did, and nobody would guess it.
    //
    // THE FIELD IMMEDIATELY BEFORE THE NUMBER, and only when it holds no
    // digits. That is tight on purpose: `deliver 592 600 1234, Lamaha Street,
    // Queenstown, 4500` has nothing before the number, so both those fields
    // stay the address, exactly as they always did. And a name is never taken
    // from after the number, because `592 600 1234, Kitty, 4500` is a line
    // this shop has always read as an address of Kitty.
    //
    // AND ONLY WHEN SOMETHING IS LEFT TO BE THE ADDRESS. The suite caught
    // this: `deliver 3000, Kitty, 592 600 9876` is a line this shop has
    // always taken, and there the telephone comes LAST, so Kitty sits in
    // front of it and was read as the name - leaving the job with no address
    // at all. The address is what the job cannot do without and a name is a
    // courtesy, so a name is never taken at the address's expense.
    // A NAME CAN COME AFTER THE NUMBER TOO, AND A PLACE NEVER BECOMES ONE.
    //
    // Reported on UPL-00087: the card read "Deliver to: the customer Shawn
    // Jacobs, 12 Lamaha Street". "the customer" is what prints when a job has
    // NO name on it at all, so "Shawn Jacobs" was sitting in the address. The
    // kitchen had written the name AFTER the number -
    //
    //   deliver 592 600 1234, Shawn Jacobs, 12 Lamaha Street, Queenstown
    //
    // - and only the field immediately BEFORE the number was ever read as a
    // name. Not merely a cosmetic line either: the card an associate gets
    // once the job is theirs falls back to the order's customer when there is
    // no recipient, and on an uplift the customer IS the restaurant, so that
    // card named the kitchen as the destination.
    //
    // AND THE SAME FAULT RAN THE OTHER WAY. The field before the number was
    // taken as a name on nothing but "it has no digits", so
    // `deliver Kitty, 592 600 1234, 12 Lamaha Street` made a person called
    // Kitty out of a village in Georgetown. One test now serves both sides.
    //
    // THE TEST IS WHETHER THE SHOP'S OWN PRICE BOOK KNOWS THE WORDS AS A
    // PLACE. Measured: "Kitty" prices as Georgetown, so `592 600 1234,
    // Kitty, 4500` goes on meaning an address of Kitty, which it always has;
    // "Shawn Jacobs" and "Aunty Pam" price as nowhere. A street name prices
    // as nowhere as well, so a field carrying a street word stays a place
    // whatever the book says - and whatever is left after taking the name out
    // has to still price, or the field was part of the address.
    const couldBeAName = (at: number): boolean => {
      const field = (fields[at] ?? '').trim();
      if (!field || at === moneyAt || /[0-9]/u.test(field)) return false;
      if (STREETY.test(field)) return false;
      if (priceDelivery(priceableEnd(field, null).place).kind === 'priced') return false;
      const left = fields
        .filter((_f, i) => i !== moneyAt && i !== phoneAt && i !== at)
        .join(', ')
        .trim();
      return left !== '' && priceDelivery(priceableEnd(left, null).place).kind === 'priced';
    };

    let inFront = -1;
    for (const at of [phoneAt - 1, phoneAt + 1]) {
      if (!recipientName && at >= 0 && couldBeAName(at)) {
        recipientName = (fields[at] ?? '').trim();
        inFront = at;
      }
    }

    const address = fields
      .filter((_f, i) => i !== moneyAt && i !== phoneAt && i !== inFront)
      .join(', ')
      .trim();

    // THE NUMBER IS NOT OPTIONAL, AND IT USED TO BE.
    //
    // Measured: `deliver 12 Lamaha Street Queenstown, 4500` booked UPL-00061
    // with no name and no number on it. This gate asked for the money and the
    // address and never for the telephone, so an associate was sent to a door
    // with nobody to ring. If the door is locked, or the flat number is wrong,
    // or nobody is in, the job is dead and a cooked meal is in a bag - and
    // the one person who could fix it in ten seconds cannot be reached.
    //
    // It is the field the job least survives without. The address can be
    // corrected at the door by somebody standing there; the price is already
    // agreed with the kitchen; the number is the only way to reach the
    // customer at all, and the base cannot message them first either way -
    // the kitchen forwards that first message, which is why the number has to
    // be right at the moment of booking rather than asked for later.
    // THE MEAL PRICE IS NOT ONE OF THESE ANY MORE. This is a delivery job:
    // the associate collects the bag and takes it to the door, and the
    // delivery charge is what they collect for doing it. Whatever the
    // customer owes the kitchen for the food is the kitchen's own arrangement
    // with them. A line that carries a figure anyway still works - see where
    // `meal` is read below - so nothing a kitchen already types is broken.
    const lacking: string[] = [];
    if (!phoneField) lacking.push("the customer's number");
    if (!address) lacking.push('the address');

    if (lacking.length > 0) {
      // WHAT IS MISSING, NAMED - not all three demanded again. A kitchen that
      // gave two of the three and is told "I need the number, the address and
      // what the meal costs" has to work out for itself which one it left
      // out, with a bag going cold on the counter.
      const held: string[] = [];
      if (phoneField) held.push(`the number *${phoneField.trim()}*`);
      if (address) held.push(`*${address}*`);
      if (moneyField) held.push(`*${moneyField.trim()}* for the meal`);
      const list = (parts: string[]): string =>
        parts.length <= 1
          ? (parts[0] ?? '')
          : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]!}`;

      return reply(
        [
          held.length > 0
            ? `I have ${list(held)}. I still need ${list(lacking)}.`
            : 'I need the number, the address and what the meal costs — all on one line:',
          '',
          '`deliver 592 600 1234, 12 Lamaha Street, Queenstown, 4500`',
          '',
          held.length > 0
            ? 'Send the line again with that in it.'
            : 'The delivery charge comes off the tariff; the meal price is yours.',
        ].join(chr10),
      );
    }

    // WHERE IT IS GOING, through the same call that prices a booking, so a
    // phoned-in order and one placed through the base cannot disagree about
    // what a journey to the same door costs.
    const placed = priceableEnd(address, null).place;

    // THROUGH THE ONE PLACE THAT PRICES A DELIVERY. This was doing its own
    // `findZone`, which is a second pricing path — the exact fault the head
    // of `delivery-place.ts` says it exists to prevent, and a kitchen
    // arguing about a figure at a gate is how anybody would have found out.
    const priced = priceDelivery(placed);

    // NEVER A DEAD END, and never the same dead end twice. A kitchen told "I
    // cannot place that" has a meal going cold and nowhere to go, so each
    // way of failing says the thing that is actually missing.
    //
    // The first version said "put the area on the end" to all of them, and
    // the commonest already HAD the area on the end: `12 Lamaha Street,
    // Queenstown` names its area exactly as the help text asks, and the
    // tariff was losing the name behind the street number and answering
    // `unknown`. So the base asked for the area it had been sent, and the
    // kitchen sent it again, and it went round forever.
    if (priced.kind === 'ask') {
      return reply(
        [
          `I have *${address}* — but there is more than one place I deliver to by that name, on different roads out of town.`,
          '',
          'Send the line again with one of these on the end:',
          ...priced.candidates.map((c) => `    \u2022 ${c}`),
        ].join(chr10),
      );
    }
    if (priced.kind === 'tooFar') {
      return reply(
        [
          `*${priced.place}* is in the tariff as a taxi fare rather than a delivery — it is too far for an associate to carry a meal there.`,
          '',
          'If the customer is somewhere nearer, send the line again with that address.',
        ].join(chr10),
      );
    }
    if (priced.kind !== 'priced') {
      return reply(
        [
          `I cannot price a delivery to *${address}* — I do not know which area that is in.`,
          '',
          'Send it again with the area on the end, like `, Queenstown` or `, Kitty`, and I will price it and find somebody.',
        ].join(chr10),
      );
    }

    // A FIGURE IS WELCOME AND NOT REQUIRED. Given one, the associate collects
    // the meal and the delivery together and hands the meal money back,
    // exactly as this shop has always done. Given none, they collect the
    // delivery charge and nothing else.
    //
    // AND A TRIFLING FIGURE IS NOT A MEAL PRICE. With the money no longer
    // required, a stray numeric field would be read as one: `592 600 1234,
    // 14, Queenstown` would put $14 of food on the job and send somebody to
    // collect it at the door. No restaurant delivery in this country costs a
    // hundred dollars, so below that the field is treated as part of the
    // address instead - which is what `14` plainly is.
    const asFigure = toMinorUnits(Number(moneyField.replace(/[^0-9.]/g, '')) || 0);
    const meal = asFigure >= toMinorUnits(100) ? asFigure : 0;

    // THE FOURTH WAY A JOB IS CREATED, guarded by the same rule as the other
    // three. A prank caller who has been stopped on WhatsApp can still ring
    // the roti shop and have the kitchen book it for them, and the kitchen has
    // no way of knowing the number is one the base has already stopped — so
    // the base tells them, before the food is cooked rather than after.
    const stopped = bookingRefusal(digitsIn(phoneField));
    if (stopped) {
      return reply(
        `🛑 The base has stopped taking bookings from *${phoneField.trim()}*. ` +
          'Do not cook it. If you think that is wrong, somebody at the base can clear the number.',
      );
    }

    const fee = priced.fee;
    const job = repo.createOutletDelivery({
      // The band it was priced in, written down with the job. Without it the
      // card cannot tell whether a pin the customer sends is anywhere near
      // the village this trip was quoted for.
      zone: priced.zone,
      phone: outlet.whatsapp,
      outletId: outlet.id,
      outletName: outlet.name,
      pickupAddress: outlet.pickupAddress || outlet.name,
      pickup:
        outlet.pickupLat !== null && outlet.pickupLng !== null
          ? { latitude: outlet.pickupLat, longitude: outlet.pickupLng }
          : null,
      recipientName,
      recipientPhone: digitsIn(phoneField),
      destinationAddress: address,
      destination: null,
      contents,
      meal,
      fee,
      prepMinutes: outlet.prepMinutes,
    });

    // Offered the moment it is written down. There is no kitchen to wait for:
    // this kitchen is the one that booked it, and the food is already made.
    // AND WHAT BECAME OF THAT OFFER IS NO LONGER THROWN AWAY.
    //
    // The outcome was discarded, so the kitchen was told "Looking for
    // somebody now" whether the offer reached the whole band or NOBODY was
    // asked at all - every associate already carrying one, or none on duty.
    // The other dispatch path in this file has told the truth about that for
    // a long time; this one never did, and a cook cannot tell the difference
    // between a job being carried and a job nobody ever saw.
    //
    // Still not awaited. A cook in the middle of an evening should not hold
    // while messages go out to a band of associates, so the confirmation goes
    // back at once and this follows a moment later.
    void offerNearestFirst(job.orderNo)
      .then((how) => reportTheOffer(outlet.whatsapp, job.orderNo, how))
      .catch((err: unknown) => console.error('[outlet] could not offer the delivery:', err));

    // TWO MESSAGES, and the second one is the point.
    //
    // Asked for: *"a price and code which the restaurant has to forward to
    // the customer"*. The kitchen's own message cannot BE that block — it
    // says the associate hands the meal money back, which is the
    // restaurant's arrangement with the base and none of the customer's
    // business. A kitchen forwards by holding a message down, so a block it
    // must not send and a block it must send cannot be one message.
    //
    // The base writes the customer's words itself rather than telling the
    // kitchen what to type, and the figure on it is the base's own — the
    // meal the kitchen typed plus the tariff — because the one thing worse
    // than no price at the door is two different ones.
    //
    // AND THE CODE GOES THE WAY IT HAS ALWAYS GONE, which the first draft of
    // this block got backwards: it said the person bringing the food would
    // say the digits and the customer should ask for them before paying.
    //
    // It is the other way round, and chapter 6 of the manual has said so all
    // along. The CUSTOMER holds the code and reads it out at the door; the
    // associate types what they hear, and typing it IS the delivery. No
    // operator message anywhere in this shop carries these digits, because a
    // code the person at the door can read off their own screen proves
    // nothing. Written backwards it invites a customer to hand five thousand
    // dollars to whoever says four digits first, which is the one thing the
    // code exists to prevent.
    //
    // IT IS ALSO THEIR WAY IN. Four digits typed back to this number is a
    // message the CUSTOMER started — free, no template, no approval — and it
    // opens the twenty-four hours in which the base may answer them at all.
    // Until that, the code was the only thing this customer held and it
    // opened nothing: they could not ask where the food was, nor correct the
    // address the kitchen typed off a telephone call.
    // AND THE WINDOW STAYS OPEN FOR THE NEXT ONE. A kitchen that just sent a
    // line is a kitchen in the middle of an evening, and the second order of
    // the night should cost no more typing than the first.
    noteAskedForTheLine(outlet);

    return [
      {
        kind: 'text',
        text: [
          `🍲 Order *${job.orderNo}*: Delivery booked`,
          '',
          // WRITTEN TO THE RESTAURANT, which is who reads it. It named the
          // shop its own name - "Your order from A Taste of Guyana Roti Shop
          // & Bakery" - which is a sentence for the customer, not for the
          // cook standing in that kitchen.
          //
          // WHO IT IS FOR AND THE ADDRESS THEY TYPED, not the tariff's name
          // for the band it priced. "To Queenstown Georgetown" is the book's
          // own label and reads like a region; "to Shawn Jacobs at 12 Lamaha
          // Street, Queenstown" is what the cook took down the telephone, and
          // shows them at a glance that both were read correctly. The band is
          // still written against the job, where the pin check needs it.
          //
          // A line may carry no name at all - it is the address and the
          // number that are required - and then the sentence is just the
          // address, rather than a dangling "to at".
          `Your order to ${recipientName ? `${recipientName} at ` : ''}${address} has been booked for delivery. We're now assigning a delivery associate and will let you know as soon as one is confirmed.`,
          '',
          // PATRICE'S WORDING, 13 December. The charge named as a charge, on
          // its own line, after the news. What was here read "The associate
          // collects $500 at the door for the delivery. Whatever the customer
          // owes you for the food is between you and them" - a sentence about
          // money the base is NOT handling, in the middle of the message
          // about the money it is.
          //
          // THE MEAL MONEY STILL HAS TO BE SAID where there is any. It is the
          // restaurant's own money travelling in somebody else's hand, and a
          // cook who is not told it comes back has been told the associate is
          // collecting $5,000 and nothing about where $4,500 of it goes.
          `Delivery charge to your customer: *${money(fee)}*`,
          ...(meal > 0
            ? [
                '',
                `The associate also collects *${money(meal)}* for the meal and hands it back to you \u2014 *${money(meal + fee)}* in all.`,
              ]
            : []),
          // AND THE SECOND MESSAGE NO LONGER SAYS THE FOOD IS MOVING.
          //
          // It used to. Both halves of what the customer is told went out
          // here, at the moment the kitchen typed the line - so a cook
          // forwarded "your order is on its way" with the roti still on the
          // counter, no associate having accepted, and nobody on the way at
          // all. If the job then sat unclaimed for eleven minutes, the
          // customer believed a thing that was not true for eleven minutes,
          // and the base had said nothing since.
          //
          // The money news still belongs here, where there is time to find
          // the cash. The words "on its way" now wait for the associate to
          // have the bag in hand - see `applyStatus`, which sends the second
          // message the moment the job goes on the way.
          // AND NOTHING AFTER THE CHARGE.
          //
          // There was a second message here, written for the customer and
          // held down and forwarded by the cook: "A Taste of Guyana has your
          // order. $500 at the door for the delivery. I will message you
          // again the moment it leaves."
          //
          // Patrice asked whether it was necessary, and it was not. The only
          // fact in it the customer did not have was the charge, and the
          // message above now names that charge to the cook, who is on the
          // telephone to them as they book it. The on-the-way block repeats
          // the figure in writing when the food actually leaves. What was
          // left was one forward per order, for nothing - and every extra
          // forward in a busy kitchen makes the forward that MATTERS easier
          // to miss.
          //
          // THE UPLIFT ONE EARNS ITS PLACE and stays: it carries the delivery
          // code read back at the door, and it is the only thing that opens
          // the customer's own line to the base - four digits typed back to
          // this number is a message THEY started.
        ].join(chr10),
      },
    ];
  }

  if (/^(pause|busy|stop)$/i.test(trimmed)) {
    repo.setOutletAccepting(outlet.code, false);
    return reply(`Paused — no new orders will reach ${outlet.name}. Send \`open\` when ready.`);
  }
  if (/^(open|resume|unpause|back)$/i.test(trimmed)) {
    return reply(openTheKitchen(outlet));
  }

  const soldOut = trimmed.match(/^(sold\s*out|out|finished|done)\s+([A-Za-z0-9-]+)$/i);
  if (soldOut) {
    const sku = soldOut[2] ?? '';
    const item = repo.getProductBySku(sku);
    if (!item || item.outletId !== outlet.id) return reply(`No item ${sku} on your menu.`);
    repo.setItemSoldOut(sku, true);
    return reply(`${item.name} marked sold out. Send \`back ${sku}\` when it returns.`);
  }
  // WHAT A DISH COSTS, SET BY THE KITCHEN THAT COOKS IT.
  //
  // The menu page on Render and the chat read the same row, so this lands
  // on both the moment it is confirmed - no redeploy, no file to edit, and
  // nobody at this end in the way of a shop changing its own prices.
  //
  // READ BACK BEFORE IT TAKES EFFECT, because it is money and a slipped
  // digit is a $3,000 dish sold at $300. Nothing is written until `yes`.
  // The dish is whatever stands between the word and the figure, so a name
  // with spaces in it - "black eye cook-up with baked chicken" - is read
  // exactly as a code is. The figure is the LAST number, which is what lets
  // a dish whose own name ends in one still be named.
  const priceAsked = trimmed.match(/^price\s+(.+?)\s+\$?\s*([0-9][0-9,.]*)$/i);
  if (priceAsked) {
    const named = (priceAsked[1] ?? '').trim();
    const { item, several } = dishTheyMean(outlet, named);
    if (several) {
      return reply(
        [
          `More than one dish answers to "${named}":`,
          '',
          several.map((p) => `\`${p.sku}\`  ${p.name} — ${money(p.price)}`).join(chr10),
          '',
          'Send the code, or more of the name.',
        ].join(chr10),
      );
    }
    if (!item) {
      return reply(
        [`No dish called "${named}" on your menu.`, '', herDishes(outlet, named)].join(chr10),
      );
    }
    const sku = item.sku;
    const asked = Math.round(Number((priceAsked[2] ?? '').replace(/,/gu, '')));
    if (!Number.isFinite(asked) || asked <= 0) {
      return reply(`${asked} is not a price I can put on ${item.name}. Send \`price ${item.sku} 2800\` for $2,800.`);
    }
    if (asked === item.price) {
      return reply(`${item.name} is already ${money(item.price)}. Nothing changed.`);
    }
    priceWaiting.set(outlet.id, { sku: item.sku, name: item.name, was: item.price, now: asked });
    return reply(
      [
        `*${item.name}*`,
        `${money(item.price)} → *${money(asked)}*`,
        '',
        'Send `yes` to make that the price, or `no` to leave it.',
      ].join(chr10),
    );
  }

  const waiting = priceWaiting.get(outlet.id);
  if (waiting) {
    if (/^(yes|yeah|yep|ok|okay|confirm|correct|sure)$/i.test(trimmed)) {
      priceWaiting.delete(outlet.id);
      repo.setOwnerPrice(waiting.sku, waiting.now);
      return reply(
        [
          `*${waiting.name}* is now *${money(waiting.now)}*.`,
          '',
          'That is live on your menu page and in the chat. It is your price',
          'now, so an import cannot overwrite it.',
        ].join(chr10),
      );
    }
    if (/^(no|nope|cancel|stop|leave it)$/i.test(trimmed)) {
      priceWaiting.delete(outlet.id);
      return reply(`Left alone — *${waiting.name}* is still ${money(waiting.was)}.`);
    }
    // ANYTHING ELSE IS NOT A YES. The question stands rather than being
    // dropped, because a kitchen that asked to change a price and got a
    // shrug does not know whether the price changed.
    priceWaiting.delete(outlet.id);
    return reply(
      [
        `I did not take that as a yes, so *${waiting.name}* is still ${money(waiting.was)}.`,
        '',
        `Send \`price ${waiting.sku} ${waiting.now}\` again if you meant to change it.`,
      ].join(chr10),
    );
  }

  const backOn = trimmed.match(/^(back|available|on)\s+([A-Za-z0-9-]+)$/i);
  if (backOn) {
    const sku = backOn[2] ?? '';
    const item = repo.getProductBySku(sku);
    if (!item || item.outletId !== outlet.id) return reply(`No item ${sku} on your menu.`);
    repo.setItemSoldOut(sku, false);
    return reply(`${item.name} is back on the menu.`);
  }

  if (/^(orders|open|queue|list)$/i.test(trimmed)) {
    // ASKED OF THE BOOK BY OUTLET, which it was not.
    //
    // `openOrders(20)` is the dispatcher's global queue and takes its twenty
    // BEFORE anybody filters by outlet. Measured: a kitchen with a $500
    // delivery of its own on the road sent `orders` and was told "Nothing
    // waiting on you right now 🎉", because those twenty were all older taxis
    // - TXI-00011 to TXI-00026 - and its own order never came into view. The
    // global queue also leaves out `ready`, which is the stage a cook cares
    // most about: food made, on the counter, waiting for somebody to come.
    const mine = repo.liveOrdersForOutlet(outlet.id);
    if (mine.length === 0) return reply('Nothing waiting on you right now. 🎉');
    return reply(
      [`*${mine.length} order(s) for ${outlet.name}*`, ...mine.map(describeForKitchen)].join('\n\n'),
    );
  }

  const ref = trimmed.match(/(?:ord[-\s]?)?0*(\d{1,6})/i);
  if (!ref) return reply(`Didn't catch an order number.\n\n${OUTLET_HELP}`);

  const order = repo.findOrder(ref[1] ?? '');
  // Deliberately the same answer for "does not exist" and "is not yours", so a
  // kitchen cannot probe for other outlets' order numbers.
  if (!order || order.outlet?.id !== outlet.id) {
    return reply(`No order ${ref[1]} for ${outlet.name}. Send \`orders\` to see yours.`);
  }

  // The kitchen handing the food over. A clock, not a status - the order is
  // only on its way when the associate says so, because only they know they
  // have it. So this writes a time and tells nobody: not the customer, who
  // would be promised a delivery that has not started, and not the base,
  // which learns it from the associate a moment later anyway.
  //
  // Matched before the status words, because "uplifted" means on its way when
  // an associate says it and only a handover when a kitchen does.
  if (/\b(handover|handed\s*over|uplift(ed)?|gone|left|picked\s*up|collected)\b/i.test(trimmed)) {
    if (order.status !== 'ready') {
      return reply(
        `${order.orderNo} is ${STATUS_LABEL[order.status]} - mark it ready before handing it over.`,
      );
    }
    const at = repo.markHandedOver(order.orderNo);
    const clock = new Date(at).toLocaleTimeString('en-GB', {
      timeZone: config.store.timezone,
      hour: 'numeric',
      minute: '2-digit',
    });
    // Anything prepared before this one and still on the counter. A count
    // says there is a problem; the numbers say which bag to look for, which
    // is the difference between a cook knowing and a cook acting.
    //
    // By when the customer ordered, not by when the food was ready: that is
    // the queue the customer is in, and an order that jumped it is exactly
    // what somebody should see.
    const waiting = repo.earlierStillWaiting(outlet.id, order.placedAt);

    return reply(
      [
        `*${order.orderNo}* uplifted at ${clock}`,
        ...(waiting.length > 0
          ? [
              `${waiting.length} earlier order${waiting.length === 1 ? '' : 's'} ready and waiting: ` +
                waiting.map((o) => o.orderNo).join(', '),
            ]
          : []),
      ].join(String.fromCharCode(10)),
    );
  }


  const matchedStatus = STATUS_WORDS.find(([pattern]) => pattern.test(trimmed));
  const matched: [RegExp, repo.OrderStatus] | undefined =
    matchedStatus ?? (findCancelReason(trimmed) ? [/./, 'cancelled'] : undefined);
  if (!matched) return reply(describeForKitchen(order));

  const status = matched[1];
  // A kitchen can also report the collection, because it watches the food
  // leave and often sees it go before anyone else does. What it still cannot
  // do is close the order: delivered is the doorstep, and only whoever stood
  // on it can say so.
  if (!['confirmed', 'ready', 'cancelled'].includes(status)) {
    return reply(
      `A kitchen can confirm an order, mark it ready, note that it was uplifted, or cancel it. Delivery is the delivery associate's end.`,
    );
  }
  // Ready before anyone accepted the order. The button is no longer offered
  // at this stage, but messages already sent still carry it, and a tap on a
  // message from last week works exactly as well as one from a minute ago.
  if (status === 'ready' && order.status === 'pending') {
    return reply(
      `${order.orderNo} has not been accepted yet - press *Confirm* first, then *Ready* when the food is up.`,
    );
  }

  // Collected before it was ever cooked is somebody tapping an old message.
  // Only the stages BEFORE ready. An order already on its way falls through
  // to the plain "already" reply below, and a delivered or cancelled one is
  // stopped by the terminal guard - both of which say something truer than
  // telling a cook to mark ready food ready.
  if (status === 'on_the_way' && ['pending', 'confirmed'].includes(order.status)) {
    return reply(
      `${order.orderNo} is ${STATUS_LABEL[order.status]} - mark it ready before saying it was uplifted.`,
    );
  }

  if (status === 'cancelled' && order.status !== 'cancelled') {
    const ask = askWhyCancelled(order, trimmed, 'outlet');
    if (ask) return ask;
    repo.setCancelReason(order.orderNo, cancellationReason(order, trimmed), 'outlet');
  }

  if (order.status === status) return reply(`${order.orderNo} is already ${STATUS_LABEL[status]}.`);

  const { body } = await applyStatus(order, status, 'outlet', outlet.whatsapp, trimmed);
  const actions = nextActions(order.orderNo, status, 'outlet');
  return actions.length > 0 ? [{ kind: 'buttons', text: body, buttons: actions }] : reply(body);
}

const describeForKitchen = (o: repo.OrderRecord): string =>
  [
    `*${o.orderNo}* — ${STATUS_LABEL[o.status]}`,
    ...o.items.map((i) => {
      const chosen = summariseStored(i.options);
      return `${i.qty} x ${i.name}${chosen ? ` — _${chosen}_` : ''}`;
    }),
  ].join('\n');

/* ------------------------------------------------------------------ delivery associates */

// Written as a literal regex, not built from a string: '\b' inside a string
// is a BACKSPACE, so the built version matched nothing at all and the
// driver's button did nothing.
const changeDestWord = /\bchange\s*destination\b/i;
/** `7 pin`, `7 location`, `send the pin for 7` — all one request. */
const pinWord = /\b(pin|location)\b/i;
/**
 * `7 take` — the Accept button on a job card, and the words behind it.
 *
 * Word boundaries, deliberately: without them this matches the "take" inside
 * "mistake", and an associate typing "sorry, my mistake" would be claiming a
 * job. That has happened to this codebase twice through a `\b` eaten by a
 * shell, so it is written out and tested rather than assumed.
 */
const takeWord = /\b(tak(?:e|es|ing)|accept(?:s|ed|ing)?|claim(?:s|ed|ing)?|mine)\b/i;
/**
 * ...unless they are saying they CANNOT.
 *
 * "Accept" is the word printed on the button, so it has to claim the job -
 * and the moment it does, "I can't take it" and "cannot accept that one"
 * claim it too. A decline must never read as an acceptance: a job silently
 * assigned to somebody who just refused it is a customer waiting on a bag
 * nobody is carrying. Checked before the word is read, not after.
 */
const cannotWord =
  /\b(can['\u2019]?t|cannot|can\s*not|won['\u2019]?t|will\s*not|unable|not)\b[^.!?]{0,16}\b(tak|accept|claim)/i;
/** `7 details` — everything about one job, asked for at the bottom of the chat. */
const detailsWord = /\b(details?|info|information)\b/i;

/**
 * The job somebody meant when they typed a command without a number.
 *
 * Carrying one, there is nothing to guess: they have already said which job
 * by holding it. Carrying several, guessing is the one thing not to do — it
 * would act on the wrong customer — so the answer is the list, with the exact
 * thing to send beside each one.
 */
function theOneInHand(
  phone: string,
  verb: string,
  none: string,
): { job: repo.OrderRecord } | { say: string } {
  const held = repo.openJobsFor(phone);
  if (held.length === 1) return { job: held[0]! };
  if (held.length === 0) {
    return {
      say:
        `${none} Send \`jobs\` to see what is waiting.${chr10}${chr10}` +
        `If you meant a job somebody else is on, send its number: \`7 ${verb}\`.`,
    };
  }
  return {
    say: [
      `Which one? You are carrying ${held.length}:`,
      '',
      ...held.map(
        (o) =>
          `\`${repo.orderDigits(o.orderNo)} ${verb}\` — ${o.orderNo}, ` +
          `${o.customerName || 'no name'}${o.address ? `, ${o.address.split(',')[0]!.trim()}` : ''}`,
      ),
    ].join(chr10),
  };
}

const DRIVER_HELP = [
  '*Delivery associate commands*',
  '',
  '`on` — clock on for your shift',
  '`off` — clock off',
  '',
  '`jobs` — uplifts waiting',
  '`7 uplifted` — you have the food',
  '`7 onboard` — a taxi: the passenger is in the car',
  '`7 delivered` — dropped off, cash taken',
  '`7 arrived` — a taxi: the passenger is where they were going',
  '`7 nobody there` — nobody came out, nothing was handed over',
  '',
  '`7 pin` — ask the customer for the exact spot, when you cannot find the door',
  '`pin` on its own does the same, when you are carrying only one',
  '`7 details` — everything about one job: who, the number, the door, the cash',
  '`details` on its own does the same, when you are carrying only one',
  '',
  '`fare Georgetown to Mahaica` — what a trip pays, before you agree it',
  '`street Garnet Street = Kitty` — tell the base where a street is',
  '`streets` — streets it has been asked about and cannot place',
  '`fare Mahaica` — from where you last pinned',
  '',
  '`cash` — what you are holding this shift',
  '`7 transfer` — hand order 7 to another associate',
  '',
  'At the door, ask for the four-digit delivery code and type it in.',
  'No code? Tap *No code* — the order still goes through.',
  '',
  'Share your location to be offered uplifts near you.',
  '',
  'Job numbers work as `7`, `ORD-7`, `TXI-7` or the whole thing — only the digits are read.',
].join('\n');

/**
 * The day's cash, by whoever is holding it.
 *
 * Counted from midnight on the store's own clock. The base trades around the
 * clock so there is no natural gap to count from, but money is reconciled
 * against the day on the till, not UTC's.
 */
function cashReport(): string {
  const from = repo.startOfStoreDay();
  const rows = repo.cashByAssociate(from);
  const loose = repo.unassignedCash(from);
  const day = from.toLocaleDateString('en-GB', {
    timeZone: config.store.timezone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  if (rows.length === 0 && loose.orders === 0) {
    return [`💰 *Cash today* — ${day}`, '', 'Nothing delivered for cash yet.'].join(chr10);
  }

  const line = (label: string, t: { orders: number; total: number }): string =>
    `${label} — ${t.orders} ${t.orders === 1 ? 'order' : 'orders'}, *${money(t.total)}*`;

  const total = rows.reduce((sum, r) => sum + r.total, 0) + loose.total;
  const count = rows.reduce((sum, r) => sum + r.orders, 0) + loose.orders;

  // NOT ALL OF IT IS YOURS. On an uplift the associate collects the meal and
  // the delivery charge in one envelope, and the meal belongs to the
  // restaurant that cooked it. A figure that lumps the two together tells an
  // associate they owe the base a restaurant's takings, which is the one
  // mistake a cash report must not make.
  const owedLines = (phone: string): string[] =>
    repo
      .owedToOutlets(phone, from)
      .map((o) => `    of which *${money(o.meal)}* back to ${o.outlet}`);

  return [
    `💰 *Cash today* — ${day}`,
    '',
    ...rows.flatMap((r) => [
      line(`${r.name || `+${r.phone}`}${r.vehicle ? ` (${r.vehicle})` : ''}`, r),
      ...owedLines(r.phone),
    ]),
    // Delivered cash with no associate on it: closed by a dispatcher rather
    // than by whoever carried it. Shown rather than dropped, because a total
    // that does not reconcile to the till is worse than an awkward row.
    ...(loose.orders > 0 ? [line('Closed by the base, nobody named', loose)] : []),
    '',
    `*${count} ${count === 1 ? 'order' : 'orders'}, ${money(total)} in all*`,
    '',
    // Said plainly, because the two halves are counted from different moments
    // and a figure nobody can reconcile is a figure nobody trusts.
    'Deliveries paid at the door, and parcels from the moment they were uplifted — a parcel is paid by the sender at the pickup, so it counts even if it came back. Card orders are not counted; nothing changes hands.',
  ].join(chr10);
}

/**
 * What dispatch is told when an order is delivered without its code.
 *
 * Named, because an unverified delivery is only worth recording if it can be
 * attributed. One of these is a flat phone battery; a dozen from the same
 * person is something else, and the base can only see the difference if the
 * name is on each one.
 */
function unverifiedWarning(order: repo.OrderRecord, phone: string, why: string): string {
  const who = repo.getAssociate(phone);
  const named = who?.name
    ? `${who.name}${who.vehicle ? ` (${who.vehicle})` : ''} +${phone}`
    : `+${phone}`;
  return [
    `⚠️ *${order.orderNo} — delivered, code not verified*`,
    '',
    `${named} reports ${why}.`,
    `Customer: ${order.customerName} +${order.contactPhone || order.phone}`,
  ].join(chr10);
}

/**
 * A delivery associate texting the base number.
 *
 * Collect and deliver, nothing else. A delivery associate cannot confirm an order, cancel
 * one, or see the queue — those are decisions for the base and the kitchen, and
 * a mis-tap on a bike should not be able to void somebody's dinner.
 */
export async function handleDriverMessage(
  text: string,
  phone = '',
  location?: LocationPin,
): Promise<OutboundMessage[]> {
  const reply = (t: string): OutboundMessage[] => [{ kind: 'text', text: t }];
  const trimmed = text.trim();
  const holding = repo.activeJobsFor(phone);

  // A pin from an associate says where they are, which decides which jobs are
  // near enough to be worth offering them.
  if (location) {
    repo.saveAssociateLocation(phone, location, 'shared');
    // Sending a pin is somebody telling you they are out working. Doing both
    // in one action is the difference between a rule people follow and one
    // they forget.
    // A pin clocks somebody on, but not past the day's limit - otherwise
    // the easy way in is also the way round the rule.
    const capped = repo.canWorkAgainAt(phone) !== null;
    const wasOff = !repo.isOnDuty(phone);
    if (!capped) repo.setDuty(phone, true);
    if (!capped && wasOff) {
      // Clocking on by pin is still clocking on. Without this, an associate
      // who starts the day by sharing their location was never handed the
      // job already cooked and waiting, and nobody turned away was ever
      // told — the typed `on` did both and the pin did neither.
      void offerWaitingWork(phone).catch((err) =>
        console.error('[staff] could not offer waiting work after a pin:', err),
      );
      void tellWhoeverIsWaiting().catch((err) =>
        console.error('[staff] could not go back to waiting customers:', err),
      );
    }
    const radius = config.associateRadiusMiles;
    return reply(
      [
        `📍 Got it${location.label ? ` — ${location.label}` : ''}.`,
        ...(capped
          ? [`🛑 You have reached ${dutyLimits().maxPerDay} hours in the last 24 and are off duty.`]
          : wasOff
            ? ['You are on duty.']
            : []),
        radius > 0
          ? `You will be offered uplifts within ${radius} miles of here. Send another pin when you move.`
          : 'Noted. Send another pin when you move.',
      ].join(chr10),
    );
  }

  // Two letters to start, one tap to stop.
  //
  // The way out is a button rather than another word on purpose: the end of a
  // shift is when somebody is tired and least likely to type anything.
  if (/^(on|in|start|working|on\s*duty|clock\s*in)$/i.test(trimmed)) {
    // The day's limit, before anything is recorded. Counted across every
    // stretch in the last 24 hours, so stopping and starting cannot reset it.
    const again = repo.canWorkAgainAt(phone);
    if (again) {
      const when = again.toLocaleTimeString('en-GB', {
        timeZone: config.store.timezone,
        hour: 'numeric',
        minute: '2-digit',
      });
      return reply(
        [
          `🛑 You have worked ${Math.floor(repo.hoursWorkedToday(phone))} hours in the last 24.`,
          '',
          `The limit is ${dutyLimits().maxPerDay}. You can clock on again from ${when}.`,
        ].join(String.fromCharCode(10)),
      );
    }

    repo.setDuty(phone, true);
    // Work may have been waiting since before they clocked on. Offered now,
    // rather than left for them to go looking for with `jobs`.
    void offerWaitingWork(phone).catch((err) =>
      console.error('[staff] could not offer waiting work on clock-on:', err),
    );
    // And the other half of the same moment: the jobs that were never
    // placed because there was nobody to carry them.
    void tellWhoeverIsWaiting().catch((err) =>
      console.error('[staff] could not go back to waiting customers:', err),
    );
    const who = repo.getAssociate(phone);
    return [
      {
        kind: 'buttons',
        text: [
          `🛵 You are on duty${who?.name ? `, ${who.name.split(' ')[0]}` : ''}. Jobs will come to you.`,
          '',
          // What actually happens now, which is a question rather than a
          // silence. Telling somebody they will be clocked off and then
          // asking them instead is a small lie that costs trust in every
          // other message the base sends.
          config.dutyCheckInMinutes > 0
            ? `After ${dutyLimits().lapseHours} hours I will ask whether you are still out — one tap and the jobs keep coming.`
            : `You will be clocked off automatically after ${dutyLimits().lapseHours} hours, so send *on* again tomorrow.`,
        ].join(String.fromCharCode(10)),
        buttons: [{ id: DUTY_OFF, title: 'Clock off', command: 'clock off' }],
      },
    ];
  }

  if (/^(off|out|stop|done|finished|off\s*duty|clock\s*off)$/i.test(trimmed)) {
    const carrying = repo.activeJobsFor(phone);
    // Read before clocking off, or the shift it refers to no longer exists.
    const since = repo.onDutySince(phone);
    const dayStart = repo.startOfStoreDay();
    const shift = repo.cashCollected(phone, since ? new Date(since) : dayStart);
    // The day as well as the shift, when they differ. Somebody who worked a
    // stretch this morning may still be carrying that money - a figure for
    // this shift alone would understate what they owe, and a figure for the
    // day would double-count anything already handed in. Both, and let the
    // person holding it say which.
    const today = repo.cashCollected(phone, dayStart);
    repo.setDuty(phone, false);
    return reply(
      [
        `👋 You are off duty. No more jobs will come to you.`,
        // The figure they are holding, said once, plainly, at the only moment
        // they are certain to read it. Nobody can hand over money they were
        // never told the amount of.
        ...(shift.orders > 0
          ? [
              '',
              `💰 ${shift.orders} ${shift.orders === 1 ? 'delivery' : 'deliveries'} for cash — *${money(shift.total)}* to hand in.`,
            ]
          : []),
        ...(today.orders > shift.orders
          ? [
              `Across today: ${today.orders} deliveries, ${money(today.total)}. Say if an earlier shift is already handed in.`,
            ]
          : []),
        // Clocking off does not finish what is already in the bag, and
        // somebody with two orders on a bike should be told so plainly.
        ...(carrying.length > 0
          ? ['', `You still have ${carrying.map((o) => o.orderNo).join(', ')} with you — please finish those.`]
          : []),
      ].join(String.fromCharCode(10)),
    );
  }

  // "What does Georgetown to Mahaica pay?" — the question a driver is asked
  // at a kerb all day, which until now had no answer short of starting a
  // booking. Read before the order-number parse: a place name has no digits
  // in it, and the parse would refuse it with the help text.
  {
    const answered = fareAnswerFor(phone, trimmed);
    if (answered) return reply(answered);
  }

  // Teaching the base a street. An associate who has driven Georgetown for
  // years knows where Garnet Street is; the map does not carry it and no
  // delivery has proved it yet.
  {
    const answered = streetCommandFor(trimmed);
    if (answered) return reply(answered);
  }

  if (/^(help|\?|commands)$/i.test(trimmed)) return reply(DRIVER_HELP);

  // What they are holding. Asked for by the person holding it, which is the
  // one party who can check the figure against their own pocket.
  if (/^(cash|money|takings)$/i.test(trimmed)) {
    const since = repo.onDutySince(phone);
    const from = since ? new Date(since) : repo.startOfStoreDay();
    const tally = repo.cashCollected(phone, from);
    return reply(
      tally.orders === 0
        ? 'No cash deliveries yet' + (since ? ' this shift.' : ' today.')
        : [
            `💰 *${money(tally.total)}* to hand in`,
            `${tally.orders} cash ${tally.orders === 1 ? 'delivery' : 'deliveries'}${since ? ' this shift' : ' today'}.`,
          ].join(chr10),
    );
  }

  if (/^(jobs|job|queue|pickups?|collections?|uplifts?)$/i.test(trimmed)) {
    const waiting = repo.ordersAwaitingPickup(10);

    // What they are already carrying is shown, never used to refuse more. Two
    // orders from the same kitchen are one trip, and an associate standing at
    // that counter is exactly the right person for the second.
    // What they are holding leads, because an undelivered order is the only
    // thing on this list they are not allowed to put off.
    const mine = holding.length > 0
      ? [
          `🛑 *Deliver first (${holding.length})*`,
          ...holding.map(describeForDriver),
          holding.length === 1
            ? 'Nothing else can be uplifted until this one is delivered.'
            : 'Nothing else can be uplifted until these are delivered.',
        ]
      : [];

    if (waiting.length === 0 && mine.length === 0) return reply('Nothing to uplift right now.');

    // Anything ready at a kitchen they are already going to is worth flagging:
    // it costs them nothing to pick up both.
    const sameStop = new Set(holding.map((o) => o.outlet?.id).filter(Boolean));
    const label = (o: repo.OrderRecord): string =>
      sameStop.has(o.outlet?.id) ? ' — *same stop as yours*' : '';

    return reply(
      [
        ...mine,
        ...(waiting.length > 0
          ? [
              `*${waiting.length} ready to uplift*`,
              ...waiting.map((o) => describeForDriver(o) + label(o)),
            ]
          : []),
      ].join('\n\n'),
    );
  }

  // Proof of delivery, answered before the order number is parsed.
  //
  // The answer to "what is the code?" is four bare digits, and the parser below
  // reads any bare number as an order number. So this has to come first - and
  // it only fires while an order of theirs is actually waiting on a code, which
  // means an associate who types `1234` meaning order 1234 still gets order
  // 1234 every other time.
  if (config.deliveryCode) {
    const awaiting = holding.filter((o) => repo.deliveryCodeExpected(o.orderNo));

    const noCode = /\bno\s*code\b/i.test(trimmed);
    const paired = /^(?:ord[-\s]?)?0*(\d{1,6})\s+(\d{4})$/.exec(trimmed);
    const bare = /^(\d{4})$/.exec(trimmed);

    // The one in their hands.
    //
    // An associate typing four digits is standing at a door, and the order
    // they are standing at is the one they picked up last. So a bare code is
    // tested against that, and every message about it names that order and no
    // other.
    //
    // This used to ask which, and list every order they were carrying with the
    // customer's name beside it. Two things wrong with that. It answers a
    // question nobody asked — they are at one door, not choosing between
    // doors — and it puts other people's undelivered orders on the screen of
    // somebody who is mid-conversation with a customer who can see it.
    const beingDelivered = [...awaiting].sort((a, b) =>
      (b.upliftedAt || '').localeCompare(a.upliftedAt || ''),
    )[0];

    const target = paired ? repo.findOrder(paired[1] ?? '') : bare ? (beingDelivered ?? null) : null;

    // A code typed against an order they are not carrying - which includes
    // every order that is over, since `holding` is what is out with them now.
    //
    // Two things have to be true at once here, and getting one of them right
    // is not enough. Nothing may be said about the order they typed: an order
    // number is four digits and sequential, so answering with "cancelled, the
    // kitchen ran out" turns the code box into a way of reading other people's
    // deliveries one guess at a time. And they must be told what to do next:
    // somebody at a door who is told only "wrong code" has been given a fault
    // and no way out of it.
    //
    // So: nothing about that order, everything about their own. The order they
    // typed is also left completely alone - no attempt counted against it -
    // or an associate fumbling a number burns a stranger's code three times
    // over, and that delivery can never be verified by the customer holding
    // the digits.
    // An order they handled themselves, which has since moved on.
    //
    // `holding` is only what is out with them right now, so every order an
    // associate has ever finished falls past it into the refusal below — and
    // gets told that a code which is perfectly correct is wrong. An associate
    // checking a parcel they delivered an hour ago was being told they had got
    // their own work wrong, about a delivery that went through properly.
    //
    // There is nothing to protect here: they carried it, and on a parcel the
    // money was theirs to collect. So they are told what became of it, and no
    // attempt is counted against a code that is already settled.
    //
    // Ownership is read off the order's own columns, never off what was typed,
    // so this cannot be reached by guessing at somebody else's order number.
    // Either of the two counts: a parcel can be uplifted by one associate and
    // delivered by another after a transfer, and the one who collected the
    // money is as entitled to know it arrived as the one who carried it.
    const me = phone.replace(/[^0-9]/g, '');
    const settledAndTheirs =
      paired &&
      target !== null &&
      !holding.some((o) => o.orderNo === target.orderNo) &&
      (target.driverPhone === me || repo.upliftedBy(target.orderNo) === me);

    if (paired && target && settledAndTheirs) {
      const verified = repo.deliveryCodeState(target.orderNo).verifiedAt;
      const what =
        target.status === 'delivered'
          ? [
              `✅ ${target.orderNo} is already delivered.`,
              '',
              verified
                ? 'The code was confirmed at the time. Nothing more is needed on it.'
                : 'It closed without the code confirmed, which is already recorded.',
            ]
          : target.status === 'returned'
            ? [
                `↩️ ${target.orderNo} went back to the sender.`,
                '',
                repo.returnReason(target.orderNo) === 'wrong_code'
                  ? 'It was returned because the code did not match.'
                  : 'It was returned because there was nobody to receive it.',
              ]
            : target.status === 'cancelled'
              ? [`🚫 ${target.orderNo} was cancelled. There is nothing to deliver on it.`]
              : // Uplifted by them, delivered by somebody else after a transfer.
                // Who is holding it now is that associate's business, not an
                // announcement to the one who handed it over.
                [`${target.orderNo} is not with you any more.`];

      return reply(
        [
          ...what,
          '',
          ...(holding.length > 0
            ? [
                `You are delivering ${holding.map((o) => o.orderNo).join(', ')}.`,
                `Send the code for that one: \`${String(
                  Number((holding[0]?.orderNo ?? '').replace(/[^0-9]/g, '')),
                )} ${paired[2]}\``,
              ]
            : ['Send `jobs` to see what there is to uplift.']),
        ].join(chr10),
      );
    }

    if (paired && target && !holding.some((o) => o.orderNo === target.orderNo)) {
      return reply(
        [
          `❌ That code is not correct for ${target.orderNo}.`,
          '',
          // What they are carrying, which is their own business and the
          // likeliest explanation - a mistyped order number. Nothing is said
          // about the order they typed, which may belong to anybody.
          ...(holding.length === 0
            ? ['You are not carrying anything right now.', 'Send `jobs` to see what there is to uplift.']
            : [
                `You are delivering ${holding.map((o) => o.orderNo).join(', ')}.`,
                '',
                // Their own order number with the digits they just typed, so
                // the next message is a correction rather than another guess.
                `Send the code for that one: \`${String(
                  Number((holding[0]?.orderNo ?? '').replace(/[^0-9]/g, '')),
                )} ${paired[2]}\``,
              ]),
        ].join(chr10),
      );
    }

    if (target && (paired || bare)) {
      const typed = (paired ? paired[2] : bare?.[1]) ?? '';
      const outcome = repo.verifyDeliveryCode(target.orderNo, typed);

      // Verified, so the gate further down now opens and the ordinary
      // delivered path runs. One route to a delivered order, not two.
      if (outcome === 'verified' || outcome === 'already') {
        return handleDriverMessage(`${target.orderNo} delivered`, phone);
      }

      if (outcome === 'wrong') {
        const left = repo.codeAttemptsLeft(target.orderNo);
        return [
          {
            kind: 'buttons',
            text: [
              // A restaurant order gets the fact and nothing else. The
              // associate is at the door with the customer in front of them
              // and knows perfectly well to ask again; a line telling them to
              // is a line they read past, and it was the same line every time.
              //
              // The three attempts are unchanged — only what is said about
              // them is.
              ...(target.kind === 'restaurant'
                ? [`That code is incorrect for ${target.orderNo}.`]
                : [
                    `❌ That code is not correct for ${target.orderNo}.`,
                    '',
                    // The person at the door, who is not always the person who
                    // ordered - and on a parcel never is. "Ask Peter" when Peter is
                    // the sender sends an associate looking for somebody who is
                    // across town.
                    ...(() => {
                      // THE NINTH PLACE, and the one UPL-00110 was still
                      // showing: "Ask A to read it from our message", A being
                      // the first word of "A Taste of Guyana Roti Shop &
                      // Bakery". That booking named nobody at the door, so
                      // this line borrowed the booker's name - which on a
                      // telephoned-in job is the kitchen. The other eight were
                      // repointed when UPL-00109 was reported; this one was
                      // missed, so the fault outlived its own fix.
                      const named = repo.atTheDoorName(target);
                      const first = spokenName(named) || 'the customer';
                      const tries = `${left} ${left === 1 ? 'try' : 'tries'} left.`;
                      return [
                        named &&
                        target.recipientName &&
                        target.recipientName !== target.customerName
                          ? `Ask ${first} for the code ${target.customerName} passed on. ${tries}`
                          : `Ask ${first} to read it from our message. ${tries}`,
                      ];
                    })(),
                  ]),
            ].join(chr10),
            // Both ways an order comes back, because at this moment the
            // associate knows which it is and nobody else ever will. A parcel
            // distinguishes them, since a code that will not verify may mean
            // it was offered at the wrong door and only the sender can find
            // out. Elsewhere the customer is the one at the door, so the only
            // question worth a button is whether anybody was there at all.
            buttons:
              target.kind === 'parcel'
                ? [wrongCodeButton(target.orderNo), nobodyThereButton(target.orderNo)]
                : [noCodeButton(target.orderNo), nobodyThereButton(target.orderNo)],
          },
        ];
      }

      // An order that never had a code is not a code that went unconfirmed.
      //
      // These are two different facts and the whole value of the unverified
      // count rests on keeping them apart - which this branch collapsed,
      // warning dispatch that a code "could not be confirmed" on orders that
      // never had one, and then forcing a delivery off what may well have been
      // a mistyped message. Say so instead, and let them close it the ordinary
      // way if that is what they meant.
      if (outcome === 'none') {
        const n = String(Number(target.orderNo.replace(/[^0-9]/g, '')));
        return reply(
          [
            `No code is needed on ${target.orderNo}.`,
            '',
            `Send \`${n} delivered\` to close it.`,
          ].join(chr10),
        );
      }

      // A parcel whose code will not verify goes back to the sender.
      //
      // The opposite of what food does, deliberately. Food is perishable and
      // the person is standing there, so an unverified delivery is better than
      // a wasted meal. A parcel is somebody's property: a code that will not
      // verify may mean the wrong door, and handing it over on a guess is how
      // it is never seen again.
      if (target.kind === 'parcel') {
        return handleDriverMessage(`${target.orderNo} wrong code`, phone);
      }

      // Spent: there was a code, and it is now exhausted. Nothing left to
      // prove, so the delivery goes through rather than somebody standing at a
      // door - and dispatch is told, truthfully this time.
      repo.giveUpOnCode(target.orderNo);
      await warnStaff(unverifiedWarning(target, phone, 'the code could not be confirmed'));
      return handleDriverMessage(`${target.orderNo} delivered`, phone);
    }

    // Four digits and nothing waiting on a code. Answered here rather than
    // left to fall through to the order-number parser below, which would read
    // `2149` as order 2149 - a different order, or none. A code attempt must
    // never be capable of moving some other order, whatever the digits are.
    if (bare && !paired && awaiting.length === 0) {
      // Again, one order and not a list. The most recently uplifted is the one
      // they are standing at; the others are nobody's business while somebody
      // is at a door.
      const carrying = [...holding].sort((a, b) =>
        (b.upliftedAt || '').localeCompare(a.upliftedAt || ''),
      )[0];
      return reply(
        !carrying
          ? [
              `Nothing of yours is waiting on a code.`,
              '',
              'Send `jobs` to see what there is to uplift.',
            ].join(chr10)
          : [
              `No code is needed on ${carrying.orderNo}.`,
              '',
              `Send \`${String(Number(carrying.orderNo.replace(/[^0-9]/g, '')))} delivered\` to close it.`,
            ].join(chr10),
      );
    }

    if (noCode) {
      // A doubled backslash here once made this `\\s` and `\\d` - a regex that
      // matches nothing, so `80 no code` from the button never found order 80
      // and silently fell back to whatever the associate happened to be
      // holding. Right while they held exactly one job, wrong the moment
      // they held two.
      const named = trimmed.match(/(?:ord[-\s]?)?0*(\d{1,6})/i);
      const which = named ? repo.findOrder(named[1] ?? '') : (awaiting[0] ?? null);
      if (which && (which.status === 'cancelled' || which.status === 'delivered')) {
        return reply(terminalMessage(which, 'driver'));
      }
      if (which) {
        repo.giveUpOnCode(which.orderNo);
        await warnStaff(unverifiedWarning(which, phone, 'the customer could not give the code'));
        return handleDriverMessage(`${which.orderNo} delivered`, phone);
      }
    }
  }

  // Handing a job to somebody else.
  //
  // The carrier gives it away rather than the other associate taking it: they
  // are the one who knows the bag is changing hands, and a job anybody could
  // claim is the hole this exists to close.
  const handing = trimmed.match(/^(?:ord[-\s]?)?0*(\d{1,6})\s+transfer(?:\s+(.+))?$/i);
  if (handing) {
    const job = repo.findOrder(handing[1] ?? '');
    if (!job) return reply(`No order ${handing[1]}. Send \`jobs\` to see what you have.`);
    if (!holding.some((o) => o.orderNo === job.orderNo)) {
      return reply(`${job.orderNo} is not with you, so it is not yours to pass on.`);
    }

    const mine = phone.replace(/[^0-9]/g, '');
    const limit = config.maxJobsPerAssociate;
    // On duty, carrying nothing, and not the person giving it away. Offering
    // somebody who is already loaded breaks the one-at-a-time rule the moment
    // they take it.
    const free = config.driverNumbers.filter(
      (p2) =>
        p2 !== mine &&
        repo.isOnDuty(p2) &&
        (limit <= 0 || repo.activeJobsFor(p2).length < limit),
    );

    const named = (handing[2] ?? '').trim();
    if (named) {
      const digits = named.replace(/[^0-9]/g, '');
      const to = free.find((p2) => {
        if (digits.length >= 6 && p2.includes(digits)) return true;
        const who = repo.getAssociate(p2);
        return Boolean(who?.name && who.name.toLowerCase().includes(named.toLowerCase()));
      });
      if (!to) {
        return reply(
          `No free ${carrierWord(job.kind)} matching "${named}". Send \`${handing[1]} transfer\` to see who can take it.`,
        );
      }

      const taker = repo.getAssociate(to);
      const takerName = taker?.name || `+${to}`;
      repo.assignDriver(job.orderNo, to);
      // Who gave it, who took it, and when. Without this the order row shows
      // only whoever finished the job, as though the first associate never
      // had it - and on a parcel that is the person holding the money.
      repo.recordEvent(job.orderNo, 'transferred', mine, `to ${takerName} +${to}`);
      void tellTransferred(job.orderNo, mine, to).catch((err: unknown) =>
        console.error('[staff] could not tell them about the transfer:', err),
      );

      // Where the money is decides what he is told. A parcel was paid for at
      // the pickup and that cash stays with whoever took it; food is paid at
      // the door by whoever gets there.
      const isParcelJob = job.kind === 'parcel';
      const uplifter = repo.upliftedBy(job.orderNo);
      return reply(
        [
          `✅ ${job.orderNo} is now with ${takerName}.`,
          '',
          isParcelJob ? 'Hand them the parcel.' : 'Hand them the order.',
          isParcelJob && uplifter === mine && job.total > 0
            ? `The ${money(job.total)} you collected stays with you — it was paid at the uplift.`
            : job.total > 0
              ? `${takerName} collects the ${money(job.total)} at the door.`
              : '',
        ]
          .filter((line) => line !== '')
          .join(chr10),
      );
    }

    if (free.length === 0) {
      const why = config.driverNumbers
        .filter((p2) => p2 !== mine)
        .map((p2) => {
          const who = repo.getAssociate(p2);
          const label = who?.name || `+${p2}`;
          const carrying = repo.activeJobsFor(p2);
          if (!repo.isOnDuty(p2)) return `${label} is off duty.`;
          return carrying.length > 0
            ? `${label} is carrying ${carrying.map((o) => o.orderNo).join(', ')}.`
            : `${label} is free.`;
        });
      return reply(
        [
          `🤝 Nobody is free to take ${job.orderNo}.`,
          '',
          ...(why.length > 0 ? why : ['There is nobody else on the list.']),
          '',
          'Finish it yourself, or ring the base.',
        ].join(chr10),
      );
    }

    return [
      {
        kind: 'buttons',
        text: `🤝 Who is taking ${job.orderNo}?`,
        // Three is WhatsApp's limit. More than three free associates and the
        // rest are reached by name: `72 transfer rohan`.
        buttons: free
          .slice(0, 3)
          .map((p2) => transferButton(job.orderNo, p2, repo.getAssociate(p2)?.name ?? '')),
      },
    ];
  }

  // A place the base asked this driver to name, for a trip the passenger
  // wants redirected. Read BEFORE the order-number parse below, or "Buxton"
  // is scanned for digits and refused.
  // The customer's new address, answered by the person carrying it. Read
  // before the order-number parse, because what arrives is a button id and
  // the digits in it are the order's, not a command.
  {
    const { destAnswerFromButtonId } = await import('./order-status.ts');
    const answered = destAnswerFromButtonId(trimmed);
    if (answered) {
      const order = repo.findOrder(answered.digits);
      const proposal = order ? repo.destProposal(order.orderNo) : null;
      if (!order || !proposal) {
        return reply('That one is already settled — nothing further to answer.');
      }

      const { settleProposedAddress } = await import('./dispatch.ts');
      const settled = await settleProposedAddress(order.orderNo, answered.ok);

      // Ending in the card, like every other message to a driver on a trip.
      //
      // Their tap spent the buttons on the message they tapped, and this
      // answer is the last thing in their chat afterwards. Plain, it leaves
      // a chauffeur who has just agreed a change with nothing to say they
      // have arrived, that nobody is there, or that the passenger called it
      // off — until the next card happens along.
      const now = repo.findOrder(order.orderNo);
      const card = now ? liveTripActions(now) : [];
      return card.length > 0
        ? [{ kind: 'buttons', text: settled, buttons: card }]
        : reply(settled);
    }
  }

  {
    const pending = repo.awaitingDestFrom(phone);
    const pendingOrder = pending ? repo.findOrder(pending) : null;

    // A tap, not a place. The card is on the bottom of their chat now, so
    // the question "where are they going now?" can be answered by tapping
    // Passenger arrived instead - and a capture that swallows anything would
    // write down a destination called "1 delivered". Matched against the
    // card's OWN commands rather than a shape, because a destination can
    // perfectly well start with a number: "14 Delph Street" is an address,
    // and a driver typing it must not be read as a command.
    const tappedInstead =
      pendingOrder !== null &&
      liveTripActions(pendingOrder).some(
        (b) => (commandFromButtonId(b.id) ?? '').toLowerCase() === trimmed.toLowerCase(),
      );
    if (pending && tappedInstead) repo.stopAskingDest(pending);

    if (pending && trimmed && !tappedInstead) {
      const { proposeDestinationToPassenger } = await import('./dispatch.ts');
      const said = await proposeDestinationToPassenger(pending, trimmed.slice(0, 160));
      const card = pendingOrder ? liveTripActions(pendingOrder) : [];
      // The driver carries on while the passenger answers, so they keep the
      // card: the trip can still arrive, and the clock can still start.
      return card.length > 0 ? [{ kind: 'buttons', text: said, buttons: card }] : reply(said);
    }
  }

  // `pin` and `details` on their own, from somebody carrying one job.
  //
  // The order number is a safeguard, not a ceremony. An associate holding
  // three deliveries who types `pin` has not said which door they are at,
  // and guessing would send the question to the wrong customer — who would
  // then be standing in the road for nothing. But somebody holding one job
  // has already said which one by holding it, and making them read a number
  // off a card they have scrolled past, one-handed, at a gate, is a toll
  // charged to the only person who could not have meant anything else.
  //
  // Read before the order-number parse, which is what refuses a bare word:
  // there are no digits in it to find.
  if (!/\d/.test(trimmed) && (pinWord.test(trimmed) || detailsWord.test(trimmed))) {
    const wantsPin = pinWord.test(trimmed);
    const found = theOneInHand(
      phone,
      wantsPin ? 'pin' : 'details',
      wantsPin
        ? 'You are not carrying anything, so there is nobody to ask.'
        : 'You are not carrying anything, so there is nothing to tell you about.',
    );
    if ('say' in found) return reply(found.say);
    if (wantsPin) {
      const { askCustomerForPin } = await import('./dispatch.ts');
      return reply(await askCustomerForPin(found.job.orderNo));
    }
    const { jobDetailsCard } = await import('./dispatch.ts');
    return reply(jobDetailsCard(found.job));
  }

  const ref = trimmed.match(/(?:ord[-\s]?)?0*(\d{1,6})/i);
  if (!ref) return reply(`Didn't catch an order number.\n\n${DRIVER_HELP}`);

  const order = repo.findOrder(ref[1] ?? '');
  if (!order) return reply(`No order ${ref[1]}. Send \`jobs\` to see what's waiting.`);

  // Waiting is not a status. The trip is still on the way with the car
  // standing still, so this is handled before the status machine rather than
  // bolted onto a ladder it does not belong on.
  // The driver raising a change of destination. They do not settle it: the
  // shop asks the passenger, and nothing moves until the passenger answers.
  // The associate asking where exactly. `7 pin`.
  //
  // Read before the status words, because "7 location" would otherwise fall
  // through to the ladder and be answered with a refusal about a status
  // nobody mentioned.
  if (pinWord.test(trimmed)) {
    const { askCustomerForPin } = await import('./dispatch.ts');
    return reply(await askCustomerForPin(order.orderNo));
  }

  // "Call customer", from a change of address whose pin did not match.
  //
  // A reply button cannot dial anything — all it can do is send its id back
  // — so the answer is the number on a line of its own, which WhatsApp makes
  // tappable, with the name to ask for and what to ask.
  //
  // And both answers again. Tapping ANY button of a message spends every
  // button on it, so without this an associate who rang the customer would
  // be left with nothing to say yes or no with, and a proposal nobody could
  // settle.
  {
    const { callCustomerFromButtonId } = await import('./order-status.ts');
    const wants = callCustomerFromButtonId(trimmed);
    if (wants) {
      const order = repo.findOrder(wants);
      if (!order) return reply(`No order ${wants}. Send \`jobs\` to see what's waiting.`);
      const proposal = repo.destProposal(order.orderNo);
      if (!proposal) {
        return reply(`${order.orderNo} is already settled — nothing further to answer.`);
      }
      const { destAnswerButtons: answers } = await import('./order-status.ts');
      const who = repo.atTheDoorName(order) || 'the customer';
      return [
        {
          kind: 'buttons',
          text: [
            `📞 ${who} — +${order.contactPhone || order.phone}`,
            '',
            `Ask whereabouts in ${proposal.place} exactly: the lot number and the road,` +
              ' or something you can see from it.',
            '',
            'Then answer below. Nothing has changed yet.',
          ].join(chr10),
          buttons: answers(repo.orderDigits(order.orderNo), 'Acknowledged', 'No, as booked'),
        },
      ];
    }
  }

  // The two answers to "nobody prices this one". `faraccept` records that
  // they were told and re-runs the acceptance; `farleave` leaves the job
  // where it is, which is the whole point of asking.
  {
    const far = trimmed.match(/^far(accept|leave)_(\d{1,6})$/i);
    if (far) {
      const target = repo.findOrder(far[2] ?? '');
      if (!target) return reply(`No order ${far[2]}. Send \`jobs\` to see what's waiting.`);
      if ((far[1] ?? '').toLowerCase() === 'leave') {
        return reply(
          `Left ${target.orderNo} where it is. Somebody at the base will have to sort that one out.`,
        );
      }
      repo.recordEvent(target.orderNo, 'far accepted', phone, 'told how far out it is');
      const { nextActions: acts } = await import('./order-status.ts');
      void acts;
      return handleDriverMessage(`${far[2]} ${target.kind === 'restaurant' || target.kind === 'grocery' ? 'uplifted' : 'confirm'}`, phone);
    }
  }

  // Taking a delivery. `7 take`, which is what the Accept button on a job
  // card sends.
  //
  // Read before the status words, because "accept" is one of them and would
  // walk a ready order backwards into `confirmed` — the kitchen's state, not
  // this one's. Nothing about the order moves here: the food is still on the
  // counter and the status still says so. What changes is whose job it is.
  // SOMEBODY SAYING THEY CANNOT, ANSWERED AS A DECLINE.
  //
  // The guard below keeps "I can't take it" from claiming a job; without this
  // the message then fell through to the job card, which reads as though the
  // base had not understood. A decline is a normal thing to say and deserves
  // a normal answer - and on a job they already hold it must never read as
  // though the base has quietly taken it off them.
  if (cannotWord.test(trimmed)) {
    const short = String(Number(order.orderNo.replace(/[^0-9]/g, '')));
    return reply(
      order.driverPhone === phone.replace(/[^0-9]/g, '')
        ? [
            `${order.orderNo} is still yours \u2014 nobody has taken it off you.`,
            `Send \`${short} transfer\` to hand it to another associate, or ring the base.`,
          ].join(chr10)
        : `No problem \u2014 ${order.orderNo} stays on offer and I will keep asking around.`,
    );
  }

  if (takeWord.test(trimmed) && !cannotWord.test(trimmed)) {
    const mine = phone.replace(/[^0-9]/g, '');
    const taken = order.driverPhone;

    if (taken && taken !== mine) {
      const who = repo.getAssociate(taken);
      return reply(
        `${order.orderNo} has already been taken${who?.name ? ` by ${who.name}` : ''}.` +
          `${chr10}${chr10}Send \`jobs\` to see what else is waiting.`,
      );
    }
    if (order.status === 'delivered' || order.status === 'cancelled' || order.status === 'returned') {
      return reply(`${order.orderNo} is ${STATUS_LABEL[order.status]} — there is nothing to take.`);
    }

    // The cap, counted against everything in their hands rather than only
    // what is on the road. Accepting IS holding it now, so a limit that
    // ignored accepted-but-not-collected jobs would mean nothing.
    const limit = config.maxJobsPerAssociate;
    const holding2 = repo.openJobsFor(mine).filter((o) => o.orderNo !== order.orderNo);
    if (limit > 0 && holding2.length >= limit) {
      return reply(
        [
          `You already have ${holding2.map((o) => o.orderNo).join(', ')}.`,
          '',
          `This base runs ${limit} at a time. Finish that one and ${order.orderNo} will come round again.`,
        ].join(chr10),
      );
    }

    // What they were shown, before the job becomes theirs.
    //
    // The trip they are agreeing to is the trip AS IT STANDS - the card below
    // is built from a fresh read, so nothing is ever mispriced by a stale
    // tap. But a card cannot be edited or withdrawn once sent, so somebody
    // may be tapping words that have since changed: a short run that is now
    // a hundred and ninety kilometres. They are told, here, before they set
    // off rather than after.
    const asOffered = repo.offerTo(order.orderNo, phone);
    if (!taken) repo.assignDriver(order.orderNo, phone);
    const fresh = repo.findOrder(order.orderNo) ?? order;

    // THE KITCHEN LEARNS SOMEBODY IS COMING. Accepting a job does not move
    // its status - it writes the associate against it - so this moment never
    // passed through `applyStatus` and the cook heard nothing about it. They
    // are the one party who can act on the news: a bag that gets packed when
    // the bike is three minutes away is a bag that is still hot at the door.
    if (!taken && fresh.kind === 'uplift') await tellTheKitchen(fresh.orderNo, 'accepted');
    const movedSince: string[] = [];
    if (asOffered) {
      const nowFrom = fresh.pickup?.address ?? '';
      const nowTo = fresh.address ?? '';
      if (asOffered.pickup && asOffered.pickup !== nowFrom) {
        movedSince.push(`the pickup was *${asOffered.pickup}*`);
      }
      if (asOffered.destination && asOffered.destination !== nowTo) {
        movedSince.push(`the destination was *${asOffered.destination}*`);
      }
    }
    const { dropLines: lines, pickupContact, pickupPinLines } = await import('./dispatch.ts');
    return [
      {
        kind: 'buttons',
        text: [
          `✅ *${fresh.orderNo}* is yours. Nobody else can take it now.`,
          '',
          ...(movedSince.length > 0
            ? [`⚠️ This changed after it was offered — ${movedSince.join(' and ')}.`, '']
            : []),
          // THE COUNTER, THE NUMBER FOR IT, AND THE PIN.
          //
          // This card had the name and the address and nothing else: an
          // associate who accepted UPL-00060 and then could not find the
          // shop had no number to ring and no pin to follow, both of which
          // were sitting on a different card they had not asked for. Read
          // from the same two functions the offer and the details card use.
          ...(fresh.outlet
            ? [
                `*Uplift from:* ${fresh.outlet.name}${fresh.outlet.pickupAddress ? `, ${fresh.outlet.pickupAddress}` : ''}`,
                ...pickupContact(fresh),
                ...pickupPinLines(fresh),
                '',
              ]
            : []),
          ...lines(fresh),
          '',
          'Tap *Uplifted* when you have it.',
        ].join(chr10),
        buttons: nextActions(fresh.orderNo, fresh.status, 'driver', {
          mine: true,
          selfAccepted: fresh.kind === 'parcel' || fresh.kind === 'taxi',
          // A telephoned-in delivery is cooked already and sits at `pending`,
          // which had no case here: this card told them to tap Uplifted and
          // gave them nothing to tap.
          alreadyMade: fresh.kind === 'uplift',
          codeExpected: repo.deliveryCodeExpected(fresh.orderNo),
        }),
      },
    ];
  }

  // `7 details` — the whole job, from the record as it stands now.
  //
  // Read before the status words for the same reason the pin is: nothing in
  // "details" is a status, and falling through to the ladder would answer a
  // question about a job with a refusal about a status nobody mentioned.
  //
  // Theirs, or nobody's. A job somebody else is carrying is somebody else's
  // customer: their name, their telephone number and their door, printed for
  // a third party who has no call on any of it. An unassigned job is fair to
  // read — it is on the waiting list, anybody may take it, and `jobs` already
  // shows what is on it.
  if (detailsWord.test(trimmed)) {
    const mine = phone.replace(/[^0-9]/g, '');
    if (order.driverPhone && order.driverPhone !== mine) {
      const who = repo.getAssociate(order.driverPhone);
      return reply(
        `${order.orderNo} is out with ${who?.name || `another ${carrierWord(order.kind)}`}, so its details are not yours to read.` +
          `${chr10}${chr10}Send \`jobs\` to see what you have and what is waiting.`,
      );
    }
    const { jobDetailsCard } = await import('./dispatch.ts');
    return reply(jobDetailsCard(order));
  }

  if (changeDestWord.test(trimmed) && order.kind === 'taxi') {
    if (order.status !== 'on_the_way') {
      return reply(
        `${order.orderNo} is ${order.status}, not under way, so there is nobody in the car to have asked. Leave it.`,
      );
    }
    repo.askDriverForDest(order.orderNo, phone);
    return [
      {
        kind: 'buttons',
        text: [
          `${order.orderNo} — where are they going now?`,
          '',
          'Send the place and I will price it and ask them to confirm.',
          'Nothing changes until they do.',
        ].join(chr10),
        // Still tappable, because a driver who taps this and then hears
        // "never mind" needs a way out that is not typing a place they are
        // no longer going to. Tapping instead of answering stands the
        // question down, which is handled above.
        buttons: liveTripActions(order),
      },
    ];
  }

  const waitWord = /\b(waiting|wait|stopped|hold(ing)?)\b/i.test(trimmed);
  const moveWord = /\b(moving|move|moved|going|off|resume[d]?)\b/i.test(trimmed);
  if ((waitWord || moveWord) && order.kind === 'taxi') {
    if (order.status !== 'on_the_way') {
      return reply(
        `${order.orderNo} is ${STATUS_LABEL[order.status]}. Waiting is charged once the passenger is in the car.`,
      );
    }
    const { waitingCharge, waitingLine } = await import('./taxi.ts');

    if (waitWord) {
      const since = repo.startWaiting(order.orderNo);
      const clock = new Date(since).toLocaleTimeString('en-GB', {
        hour: '2-digit', minute: '2-digit', hour12: false, timeZone: config.store.timezone,
      });
      return [
        {
          kind: 'buttons',
          text: [`⏱ Waiting from ${clock}. Tap when you move off.`, waitingLine()]
            .filter(Boolean)
            .join(chr10),
          buttons: nextActions(order.orderNo, 'on_the_way', 'driver', {
            canWait: true,
            waitingOpen: true,
          }),
        },
      ];
    }

    const { added, total } = repo.stopWaiting(order.orderNo);
    if (added === 0 && !order.waitingSince) {
      return reply(`${order.orderNo} was not waiting. Tap *Waiting* when you stop.`);
    }
    return [
      {
        kind: 'buttons',
        text: `⏱ ${added} min waited, ${total} in total — *${money(waitingCharge(total))}* so far.`,
        buttons: nextActions(order.orderNo, 'on_the_way', 'driver', { canWait: true }),
      },
    ];
  }

  const matched = STATUS_WORDS.find(([pattern]) => pattern.test(trimmed));

  // The car has reached the pickup.
  //
  // "Arrived" means two different things on a taxi and the difference is
  // which end of the trip it is: at the kerb it means "I am here", and with
  // somebody in the car it means "they are where they were going". Read by
  // the status, because the driver should not have to type two different
  // words for the same thing they just did.
  if (
    order.kind === 'taxi' &&
    (order.status === 'confirmed' || order.status === 'pending') &&
    /\b(at\s*pickup|arrived|arrive|here|outside)\b/i.test(trimmed)
  ) {
    const at = repo.markArrivedAtPickup(order.orderNo);
    const clock = new Date(at).toLocaleTimeString('en-GB', {
      hour: '2-digit', minute: '2-digit', hour12: false, timeZone: config.store.timezone,
    });
    // The passenger is told, which is the whole point of the tap from their
    // side: a car outside that nobody mentioned is a car they do not know is
    // theirs.
    void notifyPassengerDriverOutside(order.orderNo).catch((err: unknown) =>
      console.error('[staff] could not tell the passenger:', err),
    );
    // The reminder only where there is something to remind them of. An order
    // with no code on it had the associate told to say one anyway, which is
    // the same fault the passenger's own message had: two people sent to the
    // same kerb to exchange something neither of them has.
    //
    // The digits are deliberately NOT repeated here. They were on the card
    // that offered them the job, and the code is said once — a gate shown
    // twice is a decoration.
    const theirCode = repo.safetyCodeFor(order.orderNo);
    const firstName = spokenName(order.customerName) || 'them';
    return [
      {
        kind: 'buttons',
        text: [
          `🚕 *${order.orderNo}* — at the pickup, ${clock}.`,
          ...(theirCode
            ? [`Say the safety code to ${firstName} before they get in.`]
            : []),
        ].join(chr10),
        buttons: nextActions(order.orderNo, 'confirmed', 'driver', {
          selfAccepted: true,
          canWait: true,
          atPickup: true,
        }),
      },
    ];
  }

  // A passenger who called it off before the car reached them.
  //
  // Drivers cannot cancel anything, anywhere else, and that rule is right: an
  // associate standing at a door with food in their hand must not be able to
  // void the order. A taxi before pickup is the one case with nothing in
  // anybody's hands - the passenger has waved the car away, and recording it
  // as a no-show would be a lie about what happened, while recording nothing
  // would leave the job open for ever.
  if (order.kind === 'taxi' && /\bpassenger\s*cancell?ed\b/i.test(trimmed)) {
    if (order.status === 'on_the_way') {
      return reply(
        `${order.orderNo} is under way with the passenger in the car. Finish the trip, or ring the base.`,
      );
    }
    if (order.status !== 'pending' && order.status !== 'confirmed') {
      return reply(`${order.orderNo} is ${STATUS_LABEL[order.status]} — nothing to call off.`);
    }

    repo.setCancelReason(order.orderNo, 'Customer changed their mind', 'customer');
    repo.setOrderStatus(order.orderNo, 'cancelled');
    repo.recordEvent(order.orderNo, 'cancelled', phone, 'passenger cancelled at the pickup');
    void notifyCustomerOfStatus(repo.findOrder(order.orderNo)!, 'cancelled').catch((err) =>
      console.error('[staff] could not tell the passenger:', err),
    );
    return reply(
      [
        `${order.orderNo} → *cancelled* — the passenger called it off.`,
        'Nothing to collect. You are free for the next job.',
      ].join(chr10),
    );
  }

  // "Arrived" is the taxi's word for the end of the trip, and ONLY the
  // taxi's. A delivery associate who types "7 arrived" means they have
  // reached the kitchen, and reading that as a completed delivery would
  // close an order whose food is still on a counter.
  //
  // And only once the passenger is IN the car. Before that, the same word
  // means the driver has reached the pickup, which is handled above — two
  // ends of one trip, and the status is what tells them apart.
  const taxiArrived =
    order.kind === 'taxi' &&
    order.status === 'on_the_way' &&
    !matched &&
    /\b(arrived|arrive|here)\b/i.test(trimmed);

  if (!matched && !taxiArrived) return reply(describeForDriver(order));

  const status = taxiArrived ? ('delivered' as const) : matched![1];

  // What an associate may do, which is more for a parcel than for food.
  //
  // A parcel has no kitchen to accept it, so the associate accepts it - that
  // is the step that was missing, and without it every parcel waited at
  // `pending` for a confirmation only a staff member could give.
  // A taxi is accepted the same way and for the same reason: no kitchen is
  // going to confirm a car, so the associate taking it is the confirmation.
  // Without this the Accept button on a taxi card was refused, and the job sat
  // at `pending` with a passenger standing on a road waiting for it.
  const isParcel = order.kind === 'parcel';
  const selfAccepted = isParcel || order.kind === 'taxi';
  const mayAccept = selfAccepted && status === 'confirmed' && order.status === 'pending';

  // Anything can come back, because anything can meet a locked gate.
  //
  // This used to be parcels only, on the reasoning that food never comes back
  // because food is eaten. True of the curry and untrue of everything around
  // it: a bag of rice goes back on the shelf, and even a meal nobody can save
  // still has to be recorded as not delivered. The associate's only other
  // options were Delivered and No code, and both close the order - so a locked
  // gate was written down as a completed delivery, the customer was told their
  // order had arrived, and the associate was recorded as holding cash they had
  // never been given.
  //
  // What differs between the kinds is where the goods end up, which is the
  // shop's business and not this status's.
  const mayReturn = status === 'returned';

  if (status !== 'on_the_way' && status !== 'delivered' && !mayAccept && !mayReturn) {
    // SAY WHAT THIS ONE IS WAITING FOR, rather than reciting the three words
    // the parser happens to know.
    //
    // Measured: an associate looking at a card whose button says *Accept*,
    // typing the word "accept", was told the order could be marked uplifted,
    // delivered or returned - three moves, none of them the one the job was
    // actually waiting for, and no mention of accepting at all. The word is
    // read as taking the job now; this is for every other word that lands
    // here, and it answers with the move that exists.
    const short = String(Number(order.orderNo.replace(/[^0-9]/g, '')));
    const couldTake =
      order.driverPhone === '' &&
      (order.status === 'ready' ||
        (order.status === 'pending' && (selfAccepted || order.kind === 'uplift')));
    const theirsToCollect =
      order.driverPhone === phone && (order.status === 'pending' || order.status === 'ready');
    if (couldTake) {
      return reply(
        `${order.orderNo} is not yours yet. Tap *Accept* on the card, or send \`${short} take\`.`,
      );
    }
    if (theirsToCollect) {
      return reply(
        `${order.orderNo} is yours. Tap *Uplifted* when you have it, or send \`${short} uplifted\`.`,
      );
    }
    return reply(
      selfAccepted
        ? `A ${carrierWord(order.kind)} can accept ${order.kind === 'taxi' ? 'a job' : 'a parcel'}, mark it uplifted, delivered, or returned. Anything else is for the base.`
        : 'A delivery associate can mark an order uplifted, delivered, or returned. Anything else is for the base.',
    );
  }

  // Which of the two it was, written before the status moves so every message
  // built from the order afterwards can say so. Nobody there is a missed
  // appointment; a code that would not verify may mean the order was offered
  // at the wrong door, and on a parcel the sender is the only one who can find
  // out which.
  // A taxi's "nobody there" happens at the PICKUP, before anybody is in the
  // car — so it is reported from `confirmed`, where a parcel would still be
  // sitting on a counter. The job is the driver's; the passenger is not.
  const taxiNoShow = order.kind === 'taxi' && order.status === 'confirmed';

  if (mayReturn && (order.status === 'on_the_way' || taxiNoShow)) {
    repo.setReturnReason(
      order.orderNo,
      /wrong\s*code|bad\s*code/i.test(trimmed) ? 'wrong_code' : 'nobody_there',
    );
  }

  // Returning is for what is in their hands, not for something somebody else
  // is carrying and not for one still sitting at a counter.
  if (mayReturn && order.status !== 'on_the_way' && !taxiNoShow) {
    return reply(
      `${order.orderNo} is not out with you — there is nothing to bring back. Send \`jobs\` to see what you have.`,
    );
  }

  // First to take it owns it. The rest find it gone, which is the right
  // answer and not an error: somebody is already on their way to it.
  //
  // Every move on somebody else's job, not only accepting one. A reply
  // button never expires, so an associate who was offered this job an hour
  // ago still has a live Accept — and an Uplifted — sitting in their chat,
  // and tapping either of those would take a job out of the hands of the
  // person carrying it. The ladder is only a courtesy; this is the guard.
  //
  // Transfers are the deliberate exception: handing a job over is how it is
  // SUPPOSED to change hands, and that path assigns the new associate first.
  if (
    order.driverPhone &&
    order.driverPhone !== phone.replace(/[^0-9]/g, '') &&
    order.status !== 'delivered' &&
    order.status !== 'cancelled' &&
    order.status !== 'returned'
  ) {
    const who = repo.getAssociate(order.driverPhone);
    const n = String(Number(order.orderNo.replace(/[^0-9]/g, '')));
    return reply(
      [
        `${order.orderNo} is not yours to move.`,
        '',
        `${who?.name || carrierWordCapped(order.kind)} is ${order.kind === 'taxi' ? 'driving' : 'delivering'} it. If they have passed it to you,`,
        `they send \`${n} transfer\` — then it is yours and you can close it.`,
        '',
        'Send `jobs` to see what else is waiting.',
      ].join(chr10),
    );
  }
  // A job whose door is in no village the base prices.
  //
  // The tariff decides where the base delivers, and it has nothing to say
  // about this one — so the radius is all there is, and the person being
  // asked to ride there should say so out loud rather than discover it at
  // the far end of the trip. Asked once, and only for the rare job that
  // earns it: a priced village beyond the circle is not out of area, it is
  // somewhere the base chose to serve.
  if ((mayAccept || status === 'on_the_way') && phone && order.location) {
    const { servedSpot, checkPin: pinAgrees } = await import('./pin-check.ts');
    const spot = servedSpot(order.location);
    const range = checkRange(order.location, config.store.serviceArea);
    const alreadySaid = repo
      .orderHistory(order.orderNo)
      .some((e) => e.event === 'far accepted' && e.actor === phone.replace(/[^0-9]/g, ''));

    // Two different ways a job can be worth a question before anybody rides
    // to it, and the second is the one that actually happens.
    //
    // OUTSIDE THE AREA, which needs a radius to be configured at all. Most
    // shops never set one, and this base has not: then the tariff is the
    // whole answer to where it delivers, and this branch is silent.
    //
    // NOT WHERE THE ORDER SAYS. The pin disagrees with the village the
    // delivery was priced for — the thing the customer was already asked
    // about and may have stood by, or that arrived later from `7 pin` or an
    // address changed on the road, where nobody is asked anything. The
    // associate is the one who finds out at the far end of the trip, so
    // they are asked at the near end.
    const outside = !spot.served && range.state === 'outside';
    const disagrees =
      order.deliveryZone !== '' && pinAgrees(order.location, order.deliveryZone).state === 'elsewhere';

    if ((outside || disagrees) && !alreadySaid) {
      const verdict = order.deliveryZone
        ? pinAgrees(order.location, order.deliveryZone)
        : { state: 'ok' as const };
      const head = outside
        ? `⚠️ *${order.orderNo}* is ${formatDistance(range.distanceKm)} from the base,` +
          ` past the ${range.radiusKm} km area${spot.place ? `, and in no village we price (nearest is ${spot.place}, ${spot.km} km off)` : ''}.`
        : `⚠️ *${order.orderNo}* is priced for *${order.deliveryZone}*, but the pin is` +
          `${verdict.state === 'elsewhere' && verdict.km !== null ? ` ${verdict.km} km away` : ' somewhere else'}` +
          `${verdict.state === 'elsewhere' && verdict.looksLike ? `, nearer *${verdict.looksLike}*` : ''}.`;
      return [
        {
          kind: 'buttons',
          text: [
            head,
            '',
            outside
              ? 'Nobody has to take this one. Say so and the base will sort it out.'
              : 'Ring them before you set off, or leave it and the base will sort it out.',
          ].join(chr10),
          buttons: [
            { id: `faraccept_${repo.orderDigits(order.orderNo)}`, title: 'Take it anyway' },
            { id: `farleave_${repo.orderDigits(order.orderNo)}`, title: 'Leave it' },
          ],
        },
      ];
    }
  }
  // One delivery at a time, and the refusal doubles as the reminder.
  //
  // Somebody already carrying food across town cannot also be collecting from
  // another kitchen, and a second job is how both arrive cold. The default is
  // one; MAX_JOBS_PER_ASSOCIATE raises it, and 0 switches the limit off.
  //
  // The cost, stated plainly: two orders from the same kitchen are one trip,
  // and this refuses the second. An associate standing at that counter is the
  // right person for it. Raise the limit to 2 if that trade is worth more than
  // the certainty of knowing exactly what each associate is holding.
  //
  // COUNTED THE WAY THE ACCEPTANCE PATH COUNTS IT, which it was not.
  //
  // Measured on UPL-00059/60, cap of one: he accepts the first, is correctly
  // refused the second with "You already have UPL-00059" - and then says "60
  // on the way" instead, which was allowed. He ended up holding both, one
  // pending and one on the road, with two kitchens expecting him.
  //
  // The two guards counted differently. Accepting counts everything in their
  // hands; this one counted `holding`, which is only what is already on the
  // road, so a job accepted and not yet collected counted as nothing. That is
  // exactly what the acceptance path warns about: accepting IS holding it now.
  //
  // `holding` keeps its own meaning everywhere else - it answers "how loaded
  // are they?" for offers, and must stay the narrower reading.
  const inTheirHands = repo.openJobsFor(phone).filter((o) => o.orderNo !== order.orderNo);
  if (
    status === 'on_the_way' &&
    config.maxJobsPerAssociate > 0 &&
    order.driverPhone !== phone.replace(/[^0-9]/g, '') &&
    inTheirHands.length >= config.maxJobsPerAssociate
  ) {
    return reply(
      [
        `🛑 Finish ${inTheirHands.map((o) => o.orderNo).join(', ')} first.`,
        '',
        // What is still out, in full, because the reminder is only useful if
        // it says where to go - and the card that said so is now buried up
        // the chat under everything that has happened since.
        ...inTheirHands.flatMap((o) => [
          `*${o.orderNo}* — ${repo.atTheDoorName(o) || 'name not given'}`,
          ...(o.address ? [o.address] : []),
          `📞 +${o.recipientPhone || o.contactPhone || o.phone}`,
          ...(o.location ? [mapsLink(o.location)] : ['⚠️ No pin — ring them']),
          `Collect ${money(o.total)} cash`,
          '',
        ]),
        `${order.orderNo} stays where it is — someone else can take it, or come back for it.`,
      ].join(chr10),
    );
  }

  // Only now, with the cap honoured: a move that is refused must not leave the
  // job assigned to the person it was refused to.
  if (mayAccept && phone) repo.assignDriver(order.orderNo, phone);

  // Uplifting food nobody has prepared is how an order gets marked delivered
  // while it is still in a fryer.
  //
  // Only the stages BEFORE ready, which is the whole of it. Written as
  // "not ready" this also caught an order already on its way - which the
  // kitchen can now put there itself - and answered a delivery associate
  // tapping Uplifted on their own job card with "wait for the kitchen to
  // mark it ready",
  // about an order the kitchen had marked ready some minutes earlier.
  //
  // AND NOT ON A DELIVERY THE KITCHEN TELEPHONED IN, which this was refusing.
  // Measured: an associate who accepted UPL-00062 and walked to the counter
  // was answered "UPL-00062 is new, not yet confirmed - wait for the kitchen
  // to mark it ready" about an order that same kitchen had booked minutes
  // earlier, with the food already made. There is no kitchen to wait for and
  // nothing in a fryer: the cook rang the base BECAUSE the meal was ready.
  // The gate held the whole job shut - the associate could not collect it, so
  // the customer could never be told it was moving.
  if (
    status === 'on_the_way' &&
    order.outlet &&
    order.kind !== 'uplift' &&
    ['pending', 'confirmed'].includes(order.status)
  ) {
    return reply(
      `${order.orderNo} is ${STATUS_LABEL[order.status]} — wait for the kitchen to mark it ready.`,
    );
  }
  // Somebody else got there first - most often the kitchen, which can now
  // report the uplift itself. Saying only "already on the way" would leave
  // the associate holding the food with no Delivered button and no drop
  // details, since both of those ride on the message their own tap produces.
  // So they get that message anyway.
  if (order.status === status) {
    const already = nextActions(order.orderNo, status, 'driver', {
      codeExpected: repo.deliveryCodeExpected(order.orderNo),
    });
    const text =
      status === 'on_the_way'
        ? onTheWayCard(order)
        : `${order.orderNo} is already ${STATUS_LABEL[status]}.`;
    return already.length > 0
      ? [{ kind: 'buttons', text, buttons: already }]
      : reply(text);
  }

  if (status === 'on_the_way' && phone) repo.assignDriver(order.orderNo, phone);

  // The door code, asked for instead of completing the delivery.
  //
  // Only when the customer actually has it. An order whose code never left the
  // building - dispatched outside WhatsApp's 24-hour window, where the fixed
  // template cannot carry digits - must not be held up for digits nobody was
  // given, or every such delivery reads as a failed verification by somebody
  // who did nothing wrong.
  // Only the associate carrying it may close it.
  //
  // The code path already checked this; `delivered` and `no code` did not, so
  // anybody on the list could finish somebody else's job by typing its number.
  // Which is also how the money went astray: takings are attributed to whoever
  // the order is assigned to, so a delivery closed by the wrong person put the
  // cash on the wrong name.
  //
  // A job genuinely changing hands is a real thing, and now has a real way to
  // happen - the carrier transfers it, and the record follows the bag.
  if (
    (status === 'delivered' || status === 'returned') &&
    order.driverPhone &&
    order.driverPhone !== phone.replace(/[^0-9]/g, '')
  ) {
    const who = repo.getAssociate(order.driverPhone);
    const n = String(Number(order.orderNo.replace(/[^0-9]/g, '')));
    return reply(
      [
        `${order.orderNo} is not yours to close.`,
        '',
        `${who?.name || carrierWordCapped(order.kind)} is ${order.kind === 'taxi' ? 'driving' : 'delivering'} it. If they have passed it to you,`,
        `ask them to send \`${n} transfer\`.`,
      ].join(chr10),
    );
  }

  // A settled order, reached by a path the code branch above does not cover:
  // `7 delivered` is neither a code nor a No-code, so it arrives here. Without
  // this an associate carrying an order cancelled while they drove was asked
  // for the delivery code - a question about an order that no longer exists,
  // and no answer to it could ever be right.
  if (order.status === 'cancelled' || order.status === 'delivered') {
    return reply(terminalMessage(order, 'driver'));
  }

  // Reachable by typing `7 delivered`, which still works and still has to be
  // answered - the button is gone from the card, the word is not gone from the
  // language.
  if (status === 'delivered' && repo.deliveryCodeExpected(order.orderNo)) {
    const who = spokenName(order.customerName) || 'the customer';
    return [
      {
        kind: 'buttons',
        text: [
          `🔐 *${order.orderNo}* — ask ${who} for their delivery code.`,
          '',
          'Type the four digits to close the order.',
        ].join(chr10),
        buttons: [noCodeButton(order.orderNo)],
      },
    ];
  }

  // Finishing one frees them for the next, and something may have been cooked
  // while they were out. Fired and forgotten: the next job is a different
  // message to a different purpose, and this associate should not wait on a
  // Graph round trip to see their own delivery confirmed.
  if ((status === 'delivered' || status === 'returned') && phone) {
    void offerWaitingWork(phone).catch((err) =>
      console.error('[staff] could not offer the next job:', err),
    );
  }

  // A completed delivery is the one position we never have to ask for: they
  // were demonstrably at that doorstep when they tapped the button.
  if (status === 'delivered' && phone && order.location) {
    repo.saveAssociateLocation(phone, order.location, 'delivery');
  }

  // A trip cannot end with a clock still running. The driver who forgets to
  // tap Moving has it closed for them at the drop, which is the honest
  // moment: that is when the car stopped being theirs to wait in.
  if (order.kind === 'taxi' && order.waitingSince && (status === 'delivered' || status === 'returned')) {
    repo.stopWaiting(order.orderNo);
  }

  const { body, status: landed } = await applyStatus(order, status, 'driver', phone, text);
  // Read after the move, not before: the code is sent to the customer by the
  // very notification that `applyStatus` fires, so asked before it this would
  // always say no and the card would carry a Delivered button it should not.
  const actions = nextActions(order.orderNo, landed, 'driver', {
    codeExpected: repo.deliveryCodeExpected(order.orderNo),
    selfAccepted,
    // A taxi under way can be put on hold at the kerb.
    canWait: order.kind === 'taxi',
    atPickup: Boolean(repo.findOrder(order.orderNo)?.arrivedAt),
    waitingOpen: Boolean(repo.findOrder(order.orderNo)?.waitingSince),
  });

  // The food is in the bag and only the drop is left, so this message is the
  // one they will work from. WhatsApp cannot retire the job card above it, so
  // the newest message has to be worth more than scrolling back - the address,
  // the phone, the pin and the cash, repeated where they are now needed.
  const fresh = repo.findOrder(order.orderNo) ?? order;
  // A parcel reads differently at every stage, because the journey is not the
  // same shape: it is accepted before it is fetched, paid for at the pickup,
  // and can come back.
  const shown =
    // A taxi becomes theirs the same way a parcel does, and needs the same
    // card at that moment: who to collect, where, and the safety code they
    // have to say before the passenger gets in.
    fresh.kind === 'taxi' && landed === 'confirmed'
      ? taxiPickupCard(fresh)
      : isParcel && landed === 'confirmed'
      ? parcelUpliftCard(fresh)
      : isParcel && landed === 'on_the_way'
        ? [onTheWayCard(fresh, false), '', ...dropLines(fresh)].join(chr10)
        : isParcel && landed === 'returned'
          ? [
              `📦 *${fresh.orderNo}* is going back to ${fresh.customerName}.`,
              repo.returnReason(fresh.orderNo) === 'wrong_code'
                ? 'Reason: the code did not match.'
                : 'Reason: nobody there to take it.',
              '',
              ...(() => {
                const written = withoutPhone(
                  fresh.pickup?.address ?? '',
                  fresh.contactPhone || fresh.phone,
                );
                return written ? [written] : [];
              })(),
              `📞 ${(fresh.contactPhone || fresh.phone).replace(/[^0-9]/g, '').length >= 10 ? '+' : ''}${fresh.contactPhone || fresh.phone}`,
              '',
              'They have been told it is coming. Nothing more to collect.',
            ].join(chr10)
          : landed === 'on_the_way'
            ? onTheWayCard(fresh)
            : body;

  // No map card. The card itself opens with a link to the pin, announced as
  // such, which is one message instead of two and puts the thing they act on
  // at the bottom of the chat where they come back to it.
  const out: OutboundMessage[] = [];

  // What the waiting came to, on the card that ends the trip. The driver has
  // a fare to agree and this is the figure they add to it, said once, at the
  // moment they need it rather than at the moment it was counted.
  const settledTaxi = fresh.kind === 'taxi' && (landed === 'delivered' || landed === 'returned');
  const waitLine = await (async (): Promise<string> => {
    if (!settledTaxi || fresh.waitedMinutes <= 0) return '';
    const { waitingCharge } = await import('./taxi.ts');
    return `${chr10}⏱ Waited ${fresh.waitedMinutes} min in total — *${money(waitingCharge(fresh.waitedMinutes))}* to add to the fare.`;
  })();

  out.push(
    ...(actions.length > 0
      ? ([{ kind: 'buttons', text: shown + waitLine, buttons: actions }] as OutboundMessage[])
      : reply(shown + waitLine)),
  );

  return out;
}

const describeForDriver = (o: repo.OrderRecord): string => {
  // Cancelled or delivered: there is no money to take. Printing "Collect
  // $235,000 cash" under the word *cancelled* is an instruction and a
  // contradiction on the same card, and the instruction is the line somebody
  // acts on.
  const settled = o.status === 'cancelled' || o.status === 'delivered';
  return [
    `*${o.orderNo}* — ${STATUS_LABEL[o.status]}`,
    ...(o.outlet ? [`Pick up: ${o.outlet.name}${o.outlet.pickupAddress ? `, ${o.outlet.pickupAddress}` : ''}`] : []),
    `To: ${repo.atTheDoorName(o) || 'name not given'}`,
    ...(o.address ? [o.address] : []),
    `📞 +${o.recipientPhone || o.contactPhone || o.phone}`,
    ...(settled ? [] : o.location ? [mapsLink(o.location)] : ['⚠️ No pin — ring the customer']),
    settled
      ? o.status === 'cancelled'
        ? 'Nothing to collect — this one is cancelled.'
        : 'Nothing to collect — already delivered.'
      : `Collect ${money(o.total)} cash`,
  ].join('\n');
};
