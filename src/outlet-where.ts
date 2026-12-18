/**
 * A kitchen asking where its delivery has got to.
 *
 * WHAT WAS MEASURED, with UPL-00059 on the road and a $500 charge at the door:
 *
 *     the four digits "2907"    -> I did not catch a number in that.
 *                                  Who is it for, and what is their number?
 *     "UPL-00059"               -> the same
 *     "where is UPL-00059?"     -> the same
 *     "where is my delivery?"   -> the same
 *     "orders"                  -> Nothing waiting on you right now. 🎉
 *
 * Four dead ends and a wrong answer. A cook with a customer on the telephone
 * asking where the food is was answered by being asked to book ANOTHER
 * delivery, and the one command that does reply said there was nothing out.
 *
 * The four digits are the right key for this. The kitchen already holds them -
 * they travel inside the block it forwards to its customer - and it is the
 * kitchen's telephone that rings. Those same digits have always worked for the
 * customer and died here.
 *
 * Only this kitchen's own orders are ever searched, so the digits are not a
 * key for reading somebody else's deliveries.
 */

import * as repo from './db/repo.ts';
import { money } from './config.ts';
import { STATUS_LABEL } from './order-status.ts';

const chr10 = String.fromCharCode(10);

/** Does this read as a kitchen asking after a delivery, rather than booking one? */
export function asksWhereItIs(said: string): boolean {
  const words = said.trim();
  if (!words) return false;
  // Deliberately not `deliver`, which books one, and not a bare number, which
  // the order-number road already answers.
  return /\b(where|how\s*far|status|track|any\s*news|reach(ed)?|still\s+coming)\b/i.test(words);
}

/** The order number inside something like "where is UPL-00059?". */
function numberIn(said: string): string {
  return said.match(/(?:upl|ord|txi)[-\s]?0*(\d{1,6})/i)?.[1] ?? '';
}

/**
 * Where one order has got to, in the words a cook needs.
 *
 * The associate's name and vehicle, because that is what the cook repeats down
 * the telephone to the customer: "a man on a blue CG is bringing it". The
 * money too - a kitchen fields "how much at the door?" as often as "where is
 * it?" - and the four digits last, because a customer who has lost them asks
 * the shop they ordered from.
 */
export function whereItHasGot(order: repo.OrderRecord): string {
  const who = order.driverPhone ? repo.getAssociate(order.driverPhone) : null;
  const named = repo.atTheDoorName(order);
  const stage =
    order.status === 'on_the_way'
      ? who
        ? `${who.name} has it and is on the way.`
        : 'It is on the way.'
      : order.driverPhone
        ? `${who?.name ?? 'An associate'} is coming to collect it.`
        : order.status === 'ready'
          ? 'Made and waiting — nobody has come for it yet. I am still asking around.'
          : 'Nobody has taken it yet. I am still asking around.';

  const code = repo.deliveryCodeFor(order.orderNo);
  return [
    // NO DISPATCHER'S LABEL ON A JOB THE KITCHEN TELEPHONED IN. Measured:
    // with an associate already coming for it, the header read "new, not yet
    // confirmed" - a stage name for a job where there is nothing for a
    // kitchen to confirm. The sentence under it says where the job has got
    // to in words a cook can repeat down a telephone, which is the whole
    // answer. The label stays for an order placed through the shop, where
    // confirming and marking ready are the kitchen's own moves.
    order.kind === 'uplift' || order.kind === 'parcel'
      ? `🛵 *${order.orderNo}*`
      : `🛵 *${order.orderNo}* — ${STATUS_LABEL[order.status]}`,
    stage,
    ...(who?.vehicle ? [`🚗 ${who.vehicle}`] : []),
    ...(order.driverPhone ? [`📞 +${order.driverPhone}`] : []),
    '',
    `*Going to:* ${named || 'name not given'}`,
    ...(order.address ? [order.address] : []),
    `📞 +${order.recipientPhone || order.contactPhone || order.phone}`,
    ...(order.deliveryFee > 0
      ? ['', `*${money(order.deliveryFee)}* at the door for the delivery.`]
      : []),
    ...(code ? ['', `Their four digits are *${code}* — they read them to the associate at the door.`] : []),
  ].join(chr10);
}

/**
 * Two of this kitchen's live orders holding the same four digits.
 *
 * Possible rather than seen: the digits are random and a kitchen can have
 * twenty out at once. Guessing which one the cook meant would be worse than
 * asking - the
 * answer would name a stranger's address and a different associate, and the
 * cook would read it down the telephone believing it.
 */
function cannotTellApart(hits: repo.OrderRecord[], digits: string): string {
  return [
    `${hits.length} of yours are holding *${digits}* right now.`,
    '',
    ...hits.map((o) => `*${o.orderNo}* — ${repo.atTheDoorName(o) || 'name not given'}${o.address ? `, ${o.address}` : ''}`),
    '',
    'Send the order number and I will say where that one is.',
  ].join(chr10);
}

/**
 * The answer to a kitchen asking after its deliveries, or null when the
 * message is not that question at all.
 *
 * Three roads in, because a cook in a hurry takes whichever is nearest: the
 * four digits on their own, those digits or an order number inside a question,
 * and the question with nothing in it. The last one is the one a cook actually
 * types, and answering it is the difference between this being a feature and
 * being a syntax.
 */
export function whereAnswerFor(outlet: repo.Outlet, said: string): string | null {
  const words = said.trim();
  if (!words) return null;

  // 1. THE FOUR DIGITS ON THEIR OWN. Only answered when they match a live
  //    delivery of this kitchen's, so nothing else that is four digits long
  //    gets quietly eaten.
  const bare = words.replace(/[^0-9]/g, '');
  if (/^\d{4}$/.test(words) || (/^\d{4}$/.test(bare) && words.length <= 6)) {
    const hits = repo.outletOrdersByCode(outlet.id, bare);
    if (hits.length === 1 && hits[0]) return whereItHasGot(hits[0]);
    if (hits.length > 1) return cannotTellApart(hits, bare);
  }

  if (!asksWhereItIs(words)) return null;

  // 2. A QUESTION NAMING ONE.
  const ref = numberIn(words);
  const digits = words.match(/\b(\d{4})\b/)?.[1] ?? '';
  const named = ref ? repo.findOrder(ref) : null;
  if (named && named.outlet?.id === outlet.id) return whereItHasGot(named);
  if (digits) {
    const hits = repo.outletOrdersByCode(outlet.id, digits);
    if (hits.length === 1 && hits[0]) return whereItHasGot(hits[0]);
    if (hits.length > 1) return cannotTellApart(hits, digits);
  }
  // Named something that is not theirs, or nothing this shop knows. Said the
  // same way either way, so a kitchen cannot probe for other outlets' numbers.
  if (ref || digits) {
    return [
      `I have nothing of yours under ${ref ? `that number` : `those digits`}.`,
      '',
      'Send `orders` to see what is still out.',
    ].join(chr10);
  }

  // 3. THE QUESTION WITH NOTHING IN IT, which is how a cook asks.
  const live = repo
    .liveOrdersForOutlet(outlet.id)
    .filter((o) => o.kind === 'uplift' || o.kind === 'restaurant' || o.kind === 'parcel');
  if (live.length === 0) {
    return [
      'Nothing of yours is out right now.',
      '',
      'Send `delivery` when you have one to send.',
    ].join(chr10);
  }
  if (live.length === 1 && live[0]) return whereItHasGot(live[0]);
  return [
    `*${live.length} of yours are still out*`,
    '',
    ...live.map((o) => whereItHasGot(o)),
  ].join(chr10 + chr10);
}
