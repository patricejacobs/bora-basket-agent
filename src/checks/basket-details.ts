/**
 * What the customer said about the order reaches the order.
 *
 * The base's own checkout handed `place_order` a payment method and a doorstep
 * note. "Allergic to peanuts", a time, somebody else receiving it and points
 * being spent were all agreed to in the chat and then dropped, and nobody was
 * told. Every check here goes through the taps a customer makes, because each
 * piece worked on its own while the road between them lost all four.
 */
import * as repo from '../db/repo.ts';
import { db } from '../db/index.ts';
import { money } from '../config.ts';
import { REWARD_POINTS, REWARD_VALUE } from '../rewards.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;
type Sent = { kind: string; text?: string; buttons?: { id: string; title: string }[] }[];

export async function basketDetailsChecks(section: Section, check: Check): Promise<void> {
  section('What was said about an order reaches the order');

  const { handleIncoming } = await import('../conversation.ts');
  const { executeTool } = await import('../agent/tools.ts');
  const { isForTheKitchen } = await import('../delivery-checkout.ts');
  const { t } = await import('../language.ts');

  const rider = '5926004400';
  repo.upsertAssociate({ phone: rider, name: 'Rider Details', vehicle: 'PDD 1', active: true });
  repo.setDuty(rider, true);

  const goods = db.prepare(
    `SELECT id FROM products WHERE active = 1 AND sold_out = 0 AND outlet_id IS (
       SELECT outlet_id FROM products WHERE sku = 'RIC-001')
       AND (track_stock = 0 OR stock >= 20) AND COALESCE(options, '') = '' ORDER BY id LIMIT 2`,
  ).all() as { id: number }[];
  const [first, second] = [goods[0]!, goods[1]!];

  let next = 5926004401;
  const shopper = (named = true) => {
    const phone = String(next++);
    repo.chooseLanguage(phone, 'en');
    repo.setService(phone, 'grocery');
    if (named) repo.saveCustomer(phone, { name: 'Marcia Younge', address: '4 Diamond EBD' });
    if (named) repo.setAddressZone(phone, 'Diamond');
    repo.setCartQty(phone, first.id, 2);
    return {
      phone,
      say: async (text: string, extra: Record<string, unknown> = {}) =>
        (await handleIncoming({ phone, text, channel: 'smoke', ...extra } as never)) as Sent,
      tool: (name: string, args: Record<string, unknown> = {}) =>
        JSON.parse(executeTool(name, args, { phone, outbound: [] } as never)) as Record<string, any>,
      order: () => {
        const last = repo.recentOrders(phone, 1)[0];
        return last ? repo.findOrder(last.orderNo) : null;
      },
    };
  };
  const words = (sent: Sent): string => sent.map((m) => m.text ?? '').join('\n');
  const BV = { latitude: 6.7725, longitude: -58.0636, label: '' };

  /* --- all four at once, by the taps ----------------------------------- */
  {
    const c = shopper();
    db.prepare(
      `INSERT INTO points_ledger (phone, order_no, points, reason, created_at) VALUES (?, 'SEED-DETAILS', ?, 'earned', ?)`,
    ).run(c.phone, REWARD_POINTS, new Date().toISOString());
    const tomorrow = new Date(Date.now() + 24 * 3600_000);
    tomorrow.setUTCHours(21, 0, 0, 0); // five in the evening where the base is

    const said = c.tool('order_details', {
      kitchen_note: 'allergic to peanuts', deliver_at: tomorrow.toISOString(),
      deliver_note: 'tomorrow 5pm', recipient_name: 'Jenny Ram', recipient_phone: '592-600-9988',
      use_reward: true,
    });
    check('all four are written down in one go', said.written_down?.for_the_kitchen === 'allergic to peanuts',
      JSON.stringify(said));

    c.tool('start_delivery');
    await c.say('pick:drop:place:Beterverwagting');
    const full = repo.getCart(c.phone).total;
    const card = words(await c.say('', { location: BV }));
    check('the price shows the kitchen note', card.includes('allergic to peanuts'), card);
    check('and when it is wanted', card.includes('tomorrow 5pm'), card);
    check('and who is receiving it, with their number',
      card.includes('Jenny Ram') && card.includes('5926009988'), card);
    check('and not the buyer as the receiver', !card.includes('For *Marcia'), card);
    check('and the reward, already off the total',
      card.includes(money(REWARD_VALUE)) && card.includes(money(full - REWARD_VALUE)), card);

    await c.say('drop:gate:book');
    const made = c.order();
    check('the kitchen note is on the order', made?.kitchenNote === 'allergic to peanuts', made?.kitchenNote);
    check('the time is on the order',
      made?.deliverAt === tomorrow.toISOString() && made?.deliverNote === 'tomorrow 5pm',
      JSON.stringify([made?.deliverAt, made?.deliverNote]));
    check('the receiver is on the order',
      made?.recipientName === 'Jenny Ram' && made?.recipientPhone === '5926009988',
      JSON.stringify([made?.recipientName, made?.recipientPhone]));
    check('the pin is marked as theirs', made?.recipientPin === true && made?.location !== null);
    check('the total charged is the total shown', made?.total === full - REWARD_VALUE, String(made?.total));
    check('the points are spent', repo.pointsBalance(c.phone) === 0, String(repo.pointsBalance(c.phone)));

    const buyer = repo.getCustomer(c.phone);
    check('and the buyer still lives where they live',
      buyer.name === 'Marcia Younge' && buyer.address === '4 Diamond EBD' && buyer.location === null,
      JSON.stringify([buyer.name, buyer.address, buyer.location]));

    repo.setCartQty(c.phone, first.id, 1);
    const fresh = repo.basketDetails(c.phone);
    check('the next basket starts with none of it',
      !fresh.kitchenNote && !fresh.recipientName && !fresh.useReward && !fresh.deliverNote,
      JSON.stringify(fresh));
  }

  /* --- a receiver's street, and a changed village ---------------------- */
  {
    const c = shopper();
    c.tool('order_details', { recipient_name: 'Jenny' });
    c.tool('start_delivery');
    await c.say('pick:drop:place:Diamond');
    const asked = words(await c.say('skip'));
    check("a receiver in the buyer's own village is not sent to the buyer's door",
      repo.checkoutStep(c.phone) === 'street', asked);
    await c.say('Lot 9 Second Street');
    await c.say('drop:gate:change');
    await c.say('pick:drop:place:Beterverwagting');
    await c.say('skip');
    check('a door in the old village does not answer for the new one',
      repo.checkoutStep(c.phone) === 'street', repo.checkoutStep(c.phone));
    const card = words(await c.say('Lot 3 Mosque Road'));
    check('the new door is the one shown', card.includes('Lot 3 Mosque Road') && !card.includes('Lot 9'), card);
    await c.say('drop:gate:book');
    // WITH THE VILLAGE ON IT, after the comma, because a lot and a road is
    // an address and this is how the country writes one. The door was typed
    // as "Lot 3 Mosque Road" and the order carries where that road is - the
    // associate reads this line and nothing else. See `doorWithPlace`.
    check('and the one on the order, with its village',
      c.order()?.address === 'Lot 3 Mosque Road, Beterverwagting', c.order()?.address);
    check("the buyer's own address is untouched", repo.getCustomer(c.phone).address === '4 Diamond EBD');
  }

  /* --- said during the checkout itself --------------------------------- */
  {
    const c = shopper();
    c.tool('start_delivery');
    await c.say('pick:drop:place:Beterverwagting');
    await c.say('blue gate, and I am allergic to peanuts');
    if (repo.checkoutStep(c.phone) === 'street') await c.say('Lot 5 Sea View');
    const card = words(await c.say('no onions please'));
    check('a food note typed at the price joins the first one',
      card.includes('allergic to peanuts') && card.includes('no onions'), card);
    const timed = words(await c.say('after 5pm'));
    check('a time typed at the price is on the card', timed.includes('🕒') && timed.includes('after 5pm'), timed);
    await c.say('drop:gate:book');
    const made = c.order();
    check('both notes reach the kitchen',
      /allergic to peanuts/.test(made?.kitchenNote ?? '') && /no onions/.test(made?.kitchenNote ?? ''), made?.kitchenNote);
    check('the door keeps its half', /blue gate/.test(made?.deliveryNote ?? ''), made?.deliveryNote);
    check('and the time is the order\'s own', made?.deliverNote === 'after 5pm', made?.deliverNote);
  }

  /* --- what is kept, and what is let go -------------------------------- */
  {
    const c = shopper();
    c.tool('order_details', { kitchen_note: 'allergic to peanuts' });
    repo.setCartQty(c.phone, first.id, 0);
    repo.setCartQty(c.phone, second.id, 1);
    check('swapping the only item keeps the allergy',
      repo.basketDetails(c.phone).kitchenNote === 'allergic to peanuts');

    repo.setCartQty(c.phone, second.id, 0);
    db.prepare(`UPDATE basket_details SET updated_at = ? WHERE phone = ?`)
      .run(new Date(Date.now() - 3 * 3600_000).toISOString(), c.phone);
    repo.setCartQty(c.phone, first.id, 1);
    check('a basket started hours later does not inherit it', repo.basketDetails(c.phone).kitchenNote === '');

    c.tool('order_details', { kitchen_note: 'no salt' });
    const from = repo.cartOutletId(c.phone);
    repo.parkCart(c.phone);
    repo.restoreCart(c.phone, from);
    check('a basket set aside comes back with its note', repo.basketDetails(c.phone).kitchenNote === 'no salt');

    c.tool('start_delivery');
    await c.say('pick:drop:place:Diamond');
    await c.say('skip');
    await c.say('drop:gate:cancel');
    check('cancelling the price keeps the note with the basket',
      repo.basketDetails(c.phone).kitchenNote === 'no salt');
    repo.clearCart(c.phone);
    repo.setCartQty(c.phone, first.id, 1);
    check('emptying the basket lets it go', repo.basketDetails(c.phone).kitchenNote === '');
  }

  /* --- said first, before anything was chosen -------------------------- */
  {
    // Found in a live conversation: an allergy given as the opening line was
    // promised for later, and "eso es todo" began the checkout without it.
    const c = shopper();
    repo.clearCart(c.phone);
    const early = c.tool('order_details', { kitchen_note: 'soy alérgico al maní' });
    check('an allergy is taken before anything is in the basket', !early.error, JSON.stringify(early));
    repo.setCartQty(c.phone, first.id, 1);
    repo.setCartQty(c.phone, second.id, 1);
    check('and joins the first thing chosen', repo.basketDetails(c.phone).kitchenNote === 'soy alérgico al maní');
    repo.clearCart(c.phone);
    c.tool('order_details', { kitchen_note: 'old' });
    db.prepare(`UPDATE basket_details SET updated_at = ? WHERE phone = ?`)
      .run(new Date(Date.now() - 3 * 3600_000).toISOString(), c.phone);
    repo.setCartQty(c.phone, first.id, 1);
    check('but not one from hours ago', repo.basketDetails(c.phone).kitchenNote === '');
  }

  /* --- what is turned away --------------------------------------------- */
  {
    const c = shopper();
    const late = c.tool('order_details', { kitchen_note: 'allergic to nuts', deliver_at: '2020-01-01T17:00:00-04:00' });
    check('a time already gone is refused', /already passed/.test(late.error ?? ''), JSON.stringify(late));
    check('and the allergy beside it is kept', repo.basketDetails(c.phone).kitchenNote === 'allergic to nuts');
    check('points they do not have are refused', typeof c.tool('order_details', { use_reward: true }).error === 'string');

    const stranger = shopper(false);
    check("a receiver is not taken for a buyer nobody has named",
      typeof stranger.tool('order_details', { recipient_name: 'Jenny' }).error === 'string');
  }

  /* --- which words are for the kitchen --------------------------------- */
  const food = ['allergic to peanuts', 'no onions please', 'not spicy', 'soy alérgica al maní',
    'sin cebolla', 'sem cebola', '不要花生', 'can you tell them I have a nut allergy?'];
  const notFood = ['blue gate, ring twice', 'no bell, call me', 'third house after the pepper farm',
    'please add extra eggs', 'how much sugar?', 'no lights on the road'];
  check('food notes are heard in all four languages', food.every(isForTheKitchen),
    food.filter((w) => !isForTheKitchen(w)).join(' | '));
  check('and door notes and shopping are not', !notFood.some(isForTheKitchen),
    notFood.filter(isForTheKitchen).join(' | '));

  for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
    const all = t('checkout_kitchen_note', lang, { note: 'N0TE' }) + t('checkout_wanted', lang, { when: 'WH3N' }) +
      t('checkout_points_off', lang, { value: 'V4L' }) + t('checkout_receiver_pays', lang, { name: 'N4ME' });
    check(`the new lines are whole in ${lang}`,
      ['N0TE', 'WH3N', 'V4L', 'N4ME'].every((w) => all.includes(w)) && !/[{}]/.test(all), all);
  }

  repo.setDuty(rider, false);
  repo.upsertAssociate({ phone: rider, name: 'Rider Details', vehicle: 'PDD 1', active: false });
}
