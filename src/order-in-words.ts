/**
 * AN ORDER WRITTEN IN WORDS, READ AGAINST ONE SHOP'S MENU.
 *
 * The letters under a menu - "a x2, d x1" - are the model's doing: it writes
 * the list, so it knows which letter it gave which dish. Nothing in the base
 * could read them, and nothing in the base could read the dishes by name
 * either. That was fine while every order was typed into a conversation the
 * model was already holding.
 *
 * It stops being fine the moment an order arrives WITH the shop, in one
 * message, from a printed code or a menu page - a page can prefill one
 * message and no more. Handed that as prose, the model has standing orders to
 * welcome the customer and recite the menu, and it followed them: measured
 * twice, somebody who had already asked for two chowmein and a snapper stew
 * got the whole menu read back at them.
 *
 * So the base reads it. The division this codebase keeps everywhere - the
 * base resolves, the model only words it - and the same reader serves a
 * customer who types "2x chowmein with beef" into the conversation by hand.
 *
 * It reads against ONE shop's menu, which is what makes it safe: five dishes,
 * not a catalogue, so a near-miss is a near-miss of five things. Anything it
 * cannot place with certainty it hands back unread rather than guessing - a
 * guess here is somebody's dinner.
 */
import { asksForTheUsualAddress } from './outlet-qr.ts';
import * as repo from './db/repo.ts';
import type { Product } from './db/repo.ts';
import { parseOptionSpec, applySelection } from './menu-options.ts';

export type WordedItem = {
  product: Product;
  qty: number;
  /** As the cart stores it, so the line prices itself. */
  options: string;
  /** What one of them costs with the choice on it. */
  unit: number;
  /** "Large", for saying back what was understood. */
  chose: string;
};
export type WordedOrder = { items: WordedItem[]; unread: string[] };

/**
 * The most of any one dish a written order may place.
 *
 * A page on the internet can send any number it likes, and a kitchen reading
 * "900 snapper stew" on a Tuesday morning is a problem whether it came from a
 * fat finger or somebody amusing themselves. Over the cap it is not refused,
 * it is handed back UNREAD, so the shop asks about it like a person would.
 */
export const MOST_OF_ONE_DISH = 20;

/**
 * Words that can sit beside a dish name without changing which dish it is.
 *
 * Deliberately short. Everything not on it makes the phrase a thing the base
 * will not claim to understand, which is the right way for this to fail.
 */
const FILLER = new Set([
  'a', 'an', 'the', 'one', 'some', 'of', 'order', 'orders', 'please', 'pls',
  'plate', 'plates', 'portion', 'portions', 'meal', 'meals', 'box', 'boxes',
  'por', 'favor', 'uno', 'una', 'um', 'uma', 'thanks',
]);

function plain(s: string): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/&/gu, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * The pieces an order separates into.
 *
 * COMMAS AND LINES ONLY. "And" is not a separator here, and the suite caught
 * me treating it as one across every restaurant at once: Roti and Curry,
 * Chicken and Bacon Pizza, Sweet and Sour Pork - three kitchens whose dishes
 * were being torn in half and then handed back as two things nobody sells.
 *
 * Where a comma-piece will not resolve whole, `orderInWords` tries splitting
 * it on "and" afterwards, so "2x chowmein and 1x stew" still reads. Greedy
 * first, split second: a dish is a dish before it is two words.
 */
function pieces(said: string): string[] {
  return String(said ?? '')
    // AND FULL STOPS. A sentence ends an order as surely as a comma
    // separates one, and not cutting here cost every ticked order its last
    // dish: the page writes "1x A, 2x B. Deliver to my usual address", the
    // last comma-piece came out as "2x B. Deliver to my usual address",
    // matched nothing, and went back unread with the dish inside it. On a
    // two-item order that is half the food, and what the customer was told
    // was that part of their message had not come through.
    //
    // Only a stop that ENDS something: one followed by a space or by the
    // end of the message. "1.5L" keeps its point. No dish on the base has
    // a full stop in its name at all - 0 of 177, measured - and a check
    // holds that true, so a kitchen that one day sells a "St. Joseph Fish"
    // fails the suite loudly instead of quietly losing orders.
    .split(/\r?\n|[,;]|\.(?=\s|$)/gu)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

/** Every place an "and" could be joining two orders rather than two foods. */
function joins(piece: string): number[] {
  const at: number[] = [];
  const re = /\s+(?:and|e|y|&)\s+/giu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(piece)) !== null) at.push(m.index);
  return at;
}

/**
 * How many, and of what, out of one piece.
 *
 * Both ways round, because both are written: "2x Chowmein" off a page that
 * built the line, "Chowmein x2" off a person who thinks in the other order.
 * No number at all means one, which is what somebody naming a dish means.
 */
function countAndName(piece: string): { qty: number; name: string } {
  const lead = piece.match(/^(\d{1,3})\s*(?:[x\u00d7*]\s*)?(.+)$/u);
  if (lead) return { qty: Number(lead[1]), name: lead[2]!.trim() };
  const trail = piece.match(/^(.+?)\s*[x\u00d7*]\s*(\d{1,3})$/u);
  if (trail) return { qty: Number(trail[2]), name: trail[1]!.trim() };
  return { qty: 1, name: piece };
}

/**
 * Which dish on this menu they meant, or nothing.
 *
 * Exactly, then by one containing the other - and ONLY where a single dish
 * answers. Two dishes matching is not a close call to be broken by position
 * in the list; it is a question, and the shop asks it.
 */
function dishOnTheMenu(name: string, menu: Product[], exactOnly = false): Product | null {
  const want = plain(name);
  if (want.length < 3) return null;

  const exact = menu.filter((p) => plain(p.name) === want);
  if (exact.length === 1) return exact[0]!;
  // INSIDE A SPLIT, THE WHOLE NAME OR NOTHING. See `readPiece`.
  if (exactOnly) return null;

  const near = menu.filter((p) => {
    const have = plain(p.name);
    // THE SHORT WAY ROUND is a half-typed name: "chowmein" for "Chowmein
    // with Beef". Safe, because only a single answer is accepted.
    if (have.includes(want)) return true;
    if (!want.includes(have)) return false;
    // THE LONG WAY ROUND IS WHERE A DISH CAN HIDE INSIDE A SENTENCE AND
    // SWALLOW THE REST OF IT. Measured: "2x Chowmein and 1x Snapper Stew"
    // read whole as TWO SNAPPER STEW - the chowmein gone, no question asked,
    // and the customer would have been charged for it and never served it.
    //
    // So the words left over once the dish name is out have to be words that
    // mean nothing: courtesy, an article, a word for a portion. A leftover
    // with a digit or another noun in it is a second order, not a flourish.
    const left = want.replace(have, ' ').split(/\s+/u).filter((w) => w.length > 0);
    return left.every((w) => FILLER.has(w));
  });
  return near.length === 1 ? near[0]! : null;
}

/**
 * The choice written beside a dish, and what it costs.
 *
 * A page that offers a Large has to say Large in the words it sends, or the
 * customer is shown $2,600 and charged $1,900 - the shop losing $700 a plate
 * and the page telling a lie in the customer's favour, which is still a lie.
 * So "(Large)" rides along, and the cart stores the choice the way the cart
 * stores every other choice.
 *
 * A dish that MUST be chosen for and was not is handed back unread, so the
 * shop asks which size the way a person behind a counter would.
 */
function withTheChoice(
  dish: Product,
  said: string,
): { options: string; unit: number; chose: string } | null {
  const groups = parseOptionSpec(dish.options ?? '');
  const bracket = said.match(/\(([^)]+)\)\s*$/u);
  const picked = bracket
    ? bracket[1]!.split(/[,/]/u).map((x) => x.trim()).filter((x) => x.length > 0)
    : [];

  if (groups.length === 0) {
    // Nothing to choose, and nothing claimed to be chosen.
    return picked.length === 0 ? { options: '', unit: dish.price, chose: '' } : null;
  }

  const applied = applySelection(groups, picked);
  if (!applied.ok) return null;
  return {
    options: applied.normalized,
    unit: dish.price + applied.surcharge,
    chose: applied.summary,
  };
}

/** One piece, read whole, or nothing. */
function readOne(piece: string, menu: Product[], exactOnly = false): WordedItem | null {
  const { qty, name } = countAndName(piece);
  if (qty < 1 || qty > MOST_OF_ONE_DISH) return null;
  // The choice comes off before the name is looked up, because "Chicken
  // Fried Rice (Large)" is not the name of anything on any menu.
  const bare = name.replace(/\s*\([^)]*\)\s*$/u, '').trim();
  const dish = dishOnTheMenu(bare, menu, exactOnly);
  if (!dish) return null;
  const choice = withTheChoice(dish, name);
  if (!choice) return null;
  return { product: dish, qty, options: choice.options, unit: choice.unit, chose: choice.chose };
}

export function orderInWords(said: string, outletId: number): WordedOrder {
  const menu = repo.outletMenu(outletId).filter((p) => p.active !== 0);
  const items: WordedItem[] = [];
  const unread: string[] = [];
  if (menu.length === 0) return { items, unread };

  const keep = (got: WordedItem): void => {
    // THE SAME DISH, CHOSEN THE SAME WAY, ADDS UP - rather than the second
    // quietly replacing the first. A Large and a Small are two lines.
    const already = items.find((i) => i.product.id === got.product.id && i.options === got.options);
    if (already) already.qty = Math.min(already.qty + got.qty, MOST_OF_ONE_DISH);
    else items.push(got);
  };

  /**
   * GREEDY FIRST, SPLIT SECOND, ONE JOIN AT A TIME.
   *
   * Splitting on every "and" at once cut the dishes' own names: measured,
   * "2x Roti And Curry and 1x Snapper Stew" came back as THREE rotis,
   * because "2x Roti" and "Curry" each matched the same dish and were added
   * together. So the piece is read whole if it can be, and otherwise cut at
   * ONE join at a time - keeping only a cut where BOTH sides read - which
   * leaves a dish with "and" in its name intact and still reads two orders
   * joined by one. Either side may itself be two, so it recurses.
   */
  const readPiece = (piece: string, depth = 0): WordedItem[] | null => {
    const whole = readOne(piece, menu, depth > 0);
    if (whole) return [whole];
    if (depth >= 4) return null;
    for (const at of joins(piece)) {
      const left = piece.slice(0, at);
      const right = piece.slice(at).replace(/^\s+(?:and|e|y|&)\s+/iu, '');
      // A HALF OF A SPLIT MUST NAME A DISH IN FULL.
      //
      // Measured twice, both wrong, both the same cause: a split landing
      // INSIDE a dish's own name. "2x Roti And Curry and 1x Snapper Stew"
      // came back as THREE rotis, because "2x Roti" and "Curry" each
      // matched that one dish by a fragment and were added together.
      //
      // Half-typed names still read when the piece is read whole, which is
      // the common case and carries no ambiguity. Where an "and" has to be
      // guessed at, the guess is only allowed on certainty - and when it
      // cannot have it, the whole piece goes back unread and the shop asks.
      const a = readPiece(left, depth + 1);
      if (!a) continue;
      const b = readPiece(right, depth + 1);
      if (!b) continue;
      return [...a, ...b];
    }
    return null;
  };

  for (const piece of pieces(said)) {
    // AN INSTRUCTION IS NOT A DISH NOBODY COULD FIND.
    //
    // Now that a full stop ends a piece, "Deliver to my usual address"
    // arrives here as a piece of its own. Unread, it would be handed to
    // the model as something to ASK THE CUSTOMER ABOUT - trading a lost
    // dish for the shop asking what its own page had written. It is not
    // an order and it is not a mystery: the address step reads it.
    if (asksForTheUsualAddress(piece)) continue;

    const got = readPiece(piece);
    if (got) for (const g of got) keep(g);
    else unread.push(piece);
  }

  return { items, unread };
}

/**
 * Put what was read in the cart, and say what went in.
 *
 * Returns the line the model is handed in place of the order, so what it says
 * back is what the base actually wrote down - not what it hopes it wrote.
 */
export function putInCart(phone: string, read: WordedOrder): string {
  for (const { product, qty, options } of read.items) {
    repo.setCartQty(phone, product.id, repo.getCartQty(phone, product.id, options) + qty, options);
  }
  return read.items
    .map((i) => `${i.qty} x ${i.product.name}${i.chose ? ` (${i.chose})` : ''}`)
    .join(', ');
}
