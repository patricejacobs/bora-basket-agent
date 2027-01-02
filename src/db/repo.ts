import { randomInt } from 'node:crypto';
import { db, nowIso, HOUSE_GROCERY_CODE } from './index.ts';
import { readFileSync } from 'node:fs';
import { config, dayAtTheShop, dutyLimits, type NoShowRule } from '../config.ts';
import { searchCatalog, invalidateSearchIndex } from '../catalog/search.ts';
import { parseOptionSpec, applySelection, summariseStored } from '../menu-options.ts';
import { parseCoordinates, type LocationPin, type SavedPin } from '../location.ts';
import { zoneFeeFor } from '../zones.ts';
import { isStreetTypeWord, nearestByName, streetKey, streetPhrasesIn } from '../street-memory.ts';
import { soundalike, distance, allowance, findZone } from '../zones.ts';
import { inShoppingOrder } from '../categories.ts';
import { tidyPersonName } from '../person-name.ts';
import { pointsFor, rewardsIn, REWARD_POINTS, REWARD_VALUE } from '../rewards.ts';
import { waitingCharge } from '../taxi.ts';

export type { LocationPin, SavedPin };

export type Product = {
  id: number;
  sku: string;
  name: string;
  description: string;
  /** The same line in the other three, blank where the kitchen sent none. */
  description_es?: string;
  description_pt?: string;
  description_zh?: string;
  category: string;
  unit: string;
  price: number;
  stock: number;
  active: number;
  keywords: string;
  /** Publicly reachable HTTPS image, or empty if the product has no photo. */
  imageUrl: string;
  /** The outlet whose menu this belongs to; null for the house grocery catalogue. */
  outletId: number | null;
  /** Modifier groups in menu-options text form. Empty for groceries. */
  options: string;
  /** 0 for menu items: a kitchen cooks to order and holds no quantity. */
  trackStock: number;
  /** Set by the outlet when it has run out for the day. */
  soldOut: number;
};

/**
 * The SQLite columns are snake_case and the type is camelCase, so every read of
 * a product has to alias them. Centralised because forgetting one does not
 * fail — it silently returns undefined, which is how `image_url` once read back
 * as "no photo" on every product in the shop.
 */
export const PRODUCT_COLUMNS = `
  image_url AS imageUrl, outlet_id AS outletId,
  track_stock AS trackStock, sold_out AS soldOut`;

/**
 * A kitchen that cooks, or a grocery that packs off a shelf.
 *
 * The two share this record because they share nearly everything that matters
 * to an order: a telephone number that receives a ticket, a Confirm, a pickup
 * the associate drives to, their own hours and their own fee. What differs is
 * the wording on the ticket and which list a customer is shown.
 */
export type OutletKind = 'restaurant' | 'grocery';

export type Outlet = {
  id: number;
  code: string;
  name: string;
  kind: OutletKind;
  /** What the shop sells, in words. A cuisine for a kitchen; a range for a grocery. */
  cuisine: string;
  /**
   * The SHELF it stands on, which is not what it cooks.
   *
   * `cuisine` is a sentence written for a customer to read. This is one of a
   * short, fixed list - the heading a kitchen appears under when they are all
   * laid out together. Blank until somebody files it, and a kitchen nobody
   * has filed still appears; it just appears last.
   */
  category: string;
  /**
   * ON THE CARD, BUT NOT FOR SALE.
   *
   * A kitchen the shop is showing and cannot yet cook for: it appears on the
   * card of kitchens with its dishes and the word "Coming soon" where the
   * link would be, and NOWHERE ELSE. Not in the list a customer picks a
   * number from, not behind its own menu address, which answers 404 as it
   * does for any kitchen that cannot take an order.
   *
   * This is not the same as switched off. A Taste of Guyana is switched off:
   * it cooked yesterday and may cook tomorrow, so it reads "Not taking
   * orders at the moment". A coming-soon kitchen has never cooked here.
   */
  comingSoon: number;
  hours: string;
  prepMinutes: number;
  minOrder: number;
  /** Null means the shop's own delivery fee applies. */
  deliveryFee: number | null;
  pickupAddress: string;
  pickupLat: number | null;
  pickupLng: number | null;
  whatsapp: string;
  accepting: number;
  active: number;
};

const OUTLET_COLUMNS = `
  category,
  coming_soon AS comingSoon,
  prep_minutes AS prepMinutes, min_order AS minOrder, delivery_fee AS deliveryFee,
  pickup_address AS pickupAddress, pickup_lat AS pickupLat, pickup_lng AS pickupLng`;

export type CartLine = {
  product: Product;
  qty: number;
  lineTotal: number;
  /** Canonical option string, the part of this line's identity beyond the SKU. */
  options: string;
  /** The same choices without group names, for reading out. */
  optionsSummary: string;
  /** What the options add to each unit. */
  surcharge: number;
};

export type CartSummary = {
  lines: CartLine[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  /**
   * The outlet everything in the cart came from, or null for groceries.
   *
   * One order is one kitchen. A burger from one place and a roti from another
   * are two prep times and two collections, so a cart cannot straddle them.
   */
  outlet: Outlet | null;
};

export type Customer = {
  phone: string;
  name: string | null;
  address: string | null;
  /** The number to ring on delivery; defaults to the WhatsApp number. */
  contactPhone: string | null;
  /** Where deliveries go. Null until the customer has shared a pin. */
  location: SavedPin | null;
  /**
   * The delivery zone this customer has AGREED to, by name, or '' if none.
   *
   * Set only after the place has been read back and confirmed, which is why
   * it is stored at all: a fee worked out from an address nobody checked is a
   * figure the shop would have to defend at a door.
   */
  deliveryZone: string;
};

/**
 * Reads a pin off a customer or order row.
 *
 * Validated on the way out as well as in: a row written by an older build, or
 * by hand, could hold anything, and half a coordinate pair is not a place.
 */
function pinFromRow(row: {
  latitude: number | null;
  longitude: number | null;
  location_label?: string | null;
  location_pinned_at?: string | null;
}): SavedPin | null {
  const coords = parseCoordinates(row.latitude, row.longitude);
  if (!coords) return null;
  return {
    ...coords,
    label: row.location_label ?? '',
    pinnedAt: row.location_pinned_at ?? '',
  };
}

/* ------------------------------------------------------------------ catalog */

/**
 * The aisles of one shop.
 *
 * Scoped, because the answer to "what do you sell?" is one shop's range.
 * Unscoped it would pool a grocery's shelves with every kitchen's menu and
 * offer the customer categories they cannot order from where they are standing.
 */
export function listCategories(outletId?: number | null): { category: string; count: number }[] {
  const scoped = outletId !== undefined && outletId !== null;
  const sql = `SELECT category, COUNT(*) AS count FROM products
       WHERE active = 1${scoped ? ' AND outlet_id = ?' : ''} GROUP BY category`;
  const rows = (scoped ? db.prepare(sql).all(outletId) : db.prepare(sql).all()) as {
    category: string;
    count: number;
  }[];
  // Shopping order rather than alphabetical, which opened the list with Baby,
  // Bakery and Baking and put fresh produce in the middle. A kitchen's own
  // categories are not in that list and keep their alphabetical order after
  // it, which is right: a menu is not a set of aisles.
  return inShoppingOrder(rows);
}

/**
 * Everything in one aisle, in the order a shelf would hold it.
 *
 * Name order rather than price or popularity: a customer reading a numbered
 * list is scanning for a word, and the same aisle looks the same every time
 * they open it. Sold-out items stay on the list and are marked - a shop that
 * silently hides what it has run out of looks like a shop that never had it.
 */
export function productsInCategory(outletId: number | null, category: string): Product[] {
  const scoped = outletId !== null;
  const sql = `SELECT *, ${PRODUCT_COLUMNS} FROM products
     WHERE active = 1 AND category = ? COLLATE NOCASE${scoped ? ' AND outlet_id = ?' : ''}
     ORDER BY name COLLATE NOCASE ASC`;
  const rows = scoped ? db.prepare(sql).all(category, outletId) : db.prepare(sql).all(category);
  return rows as unknown as Product[];
}

export function getProductBySku(sku: string): Product | null {
  const row = db
    .prepare(
      `SELECT *, ${PRODUCT_COLUMNS} FROM products WHERE sku = ? COLLATE NOCASE AND active = 1`,
    )
    .get(sku.trim());
  return (row as Product | undefined) ?? null;
}

/* ------------------------------------------------------------------ outlets */

/**
 * The shops in use, optionally narrowed to one kind.
 *
 * Narrowing matters: someone who asked for takeaway must not be offered a
 * supermarket, and someone shopping for rice must not be offered a roti shop.
 */
/**
 * The shops a customer can be offered. Never a shop that cannot take an order.
 *
 * `coming_soon = 0` is in the test and not left to `active`, so that the flag
 * ALONE is enough. A kitchen filed as coming soon and left active by mistake
 * would otherwise be offered a number in the chat, and the customer who
 * replied with it would be ordering from a kitchen that has never cooked.
 */
export function listOutlets(kind?: OutletKind): Outlet[] {
  const where = kind
    ? `active = 1 AND coming_soon = 0 AND kind = ?`
    : `active = 1 AND coming_soon = 0`;
  const sql = `SELECT *, ${OUTLET_COLUMNS} FROM outlets WHERE ${where} ORDER BY name`;
  const rows = kind ? db.prepare(sql).all(kind) : db.prepare(sql).all();
  return rows as unknown as Outlet[];
}

/**
 * Takes a shop off the base entirely. FOR FIXTURES, not for the shop floor.
 *
 * A check that invents a kitchen has to take it away again. A kitchen left
 * behind is swept by every check that runs after it: it was told it had not
 * written in, it was asked for an address a tariff could price, and it was
 * counted among the kitchens the shop has. Three of those were real failures
 * caused by nothing but tidy-up that was never done.
 *
 * Nothing on the shop floor should call this. A shop that stops trading is
 * switched off, which keeps its orders, its history and its name; this
 * removes the row. The orders of a deleted shop would be orphaned, so only
 * ever use it on a shop invented seconds earlier by the code calling it.
 */
export function deleteOutletByCode(code: string): void {
  // ITS DISHES GO WITH IT. A shop's products hold a foreign key to its row,
  // so deleting the shop alone fails outright - and the first check to
  // invent a kitchen WITH a menu on it is the one that found out. Leaving
  // the dishes would be worse than failing: they would belong to nobody and
  // be swept up by every check that ran afterwards.
  const row = db.prepare('SELECT id FROM outlets WHERE code = ? COLLATE NOCASE').get(code.trim()) as
    | { id: number }
    | undefined;
  if (row) db.prepare('DELETE FROM products WHERE outlet_id = ?').run(row.id);
  db.prepare('DELETE FROM outlets WHERE code = ? COLLATE NOCASE').run(code.trim());
  invalidateSearchIndex();
}

/**
 * Every kitchen, OPEN OR CLOSED, for the page that lays them all out.
 *
 * `listOutlets` hides a closed shop on purpose, because the chat must never
 * offer one - a customer told to order from a kitchen that is switched off
 * has been wasted. The page is the one place that wants them anyway: it greys
 * a closed kitchen out, with no link, so somebody who knows the place learns
 * it exists and will be back instead of concluding the shop never carried it.
 *
 * Nothing but the page should call this. The chat should keep using
 * `listOutlets`, which cannot hand back a shop that cannot cook.
 */
export function everyKitchen(): Outlet[] {
  const sql = `SELECT *, ${OUTLET_COLUMNS} FROM outlets WHERE kind = 'restaurant' ORDER BY name`;
  return db.prepare(sql).all() as unknown as Outlet[];
}

/**
 * The grocery a customer shops in when they have not chosen one.
 *
 * With a single grocery — which is where every shop starts — this is what
 * removes the choosing step entirely: the customer says "groceries" and is
 * already in the shop, exactly as they were when a grocery was not a shop at
 * all. With several, there is a real decision to make and this returns null so
 * the caller asks instead of guessing.
 *
 * Picking the nearest one to the customer would go here. It is deliberately
 * not here yet: it needs the customer's pin before the catalogue rather than
 * at checkout, and across the Demerara a straight line is the wrong measure.
 */
export function defaultGrocery(): Outlet | null {
  const groceries = listOutlets('grocery');
  return groceries.length === 1 ? (groceries[0] ?? null) : null;
}

/** The house grocery, which every product with no shop of its own belongs to. */
export function houseGroceryId(): number | null {
  const row = db.prepare(`SELECT id FROM outlets WHERE code = ?`).get(HOUSE_GROCERY_CODE) as
    | { id: number }
    | undefined;
  return row?.id ?? null;
}

export function getOutlet(code: string): Outlet | null {
  const row = db
    .prepare(
      `SELECT *, ${OUTLET_COLUMNS} FROM outlets
         WHERE code = ? COLLATE NOCASE AND active = 1 AND coming_soon = 0`,
    )
    .get(code.trim());
  return (row as Outlet | undefined) ?? null;
}

/**
 * The outlet changed most recently.
 *
 * Used to attach a location pin to the restaurant a staff member has just set
 * up. Ordered by when it was last written, not by name — an earlier version
 * took the last of an alphabetical list, which quietly put the collection pin
 * on whichever outlet happened to sort last.
 */
export function mostRecentlyTouchedOutlet(): Outlet | null {
  const row = db
    .prepare(`SELECT *, ${OUTLET_COLUMNS} FROM outlets WHERE active = 1 ORDER BY updated_at DESC, id DESC LIMIT 1`)
    .get();
  return (row as Outlet | undefined) ?? null;
}

export function outletById(id: number): Outlet | null {
  const row = db.prepare(`SELECT *, ${OUTLET_COLUMNS} FROM outlets WHERE id = ?`).get(id);
  return (row as Outlet | undefined) ?? null;
}

/** The outlet whose WhatsApp number this is, for routing a kitchen's replies. */
export function outletByWhatsapp(phone: string): Outlet | null {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const row = db
    .prepare(`SELECT *, ${OUTLET_COLUMNS} FROM outlets WHERE whatsapp = ? AND active = 1`)
    .get(digits);
  return (row as Outlet | undefined) ?? null;
}

export function upsertOutlet(o: {
  code: string;
  name: string;
  /** Defaults to a kitchen, which is what an outlet meant before groceries were one. */
  kind?: OutletKind;
  cuisine?: string;
  category?: string;
  comingSoon?: number;
  hours?: string;
  prepMinutes?: number;
  minOrder?: number;
  deliveryFee?: number | null;
  pickupAddress?: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  whatsapp?: string;
  accepting?: number;
  active?: number;
}): void {
  db.prepare(
    `INSERT INTO outlets
       (code, name, kind, cuisine, category, coming_soon, hours, prep_minutes, min_order, delivery_fee,
        pickup_address, pickup_lat, pickup_lng, whatsapp, accepting, active, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET
       name = excluded.name, kind = excluded.kind,
       cuisine = excluded.cuisine, category = excluded.category,
       coming_soon = excluded.coming_soon,
       hours = excluded.hours,
       prep_minutes = excluded.prep_minutes, min_order = excluded.min_order,
       delivery_fee = excluded.delivery_fee, pickup_address = excluded.pickup_address,
       pickup_lat = excluded.pickup_lat, pickup_lng = excluded.pickup_lng,
       whatsapp = excluded.whatsapp, active = excluded.active,
       updated_at = excluded.updated_at`,
  ).run(
    o.code,
    o.name,
    o.kind ?? 'restaurant',
    o.cuisine ?? '',
    o.category ?? '',
    o.comingSoon ?? 0,
    o.hours ?? '',
    o.prepMinutes ?? 20,
    o.minOrder ?? 0,
    o.deliveryFee ?? null,
    o.pickupAddress ?? '',
    o.pickupLat ?? null,
    o.pickupLng ?? null,
    (o.whatsapp ?? '').replace(/[^0-9]/g, ''),
    o.accepting ?? 1,
    o.active ?? 1,
    nowIso(),
  );
  invalidateSearchIndex();
}

/**
 * The outlet's own switch for "we are slammed" or "closing early".
 *
 * Deliberately not `active`: that is whether you trade with them at all, and a
 * kitchen must never be able to remove itself from your books.
 */
export function setOutletAccepting(code: string, accepting: boolean): void {
  db.prepare(`UPDATE outlets SET accepting = ?, updated_at = ? WHERE code = ? COLLATE NOCASE`).run(
    accepting ? 1 : 0,
    nowIso(),
    code,
  );
}

/**
 * Which menu this customer is looking at, if any.
 *
 * Stored rather than carried in the conversation because the agent cannot be
 * relied on to remember it for twenty turns, and a search that quietly widens
 * back to the whole catalogue would offer frozen wings to someone ordering from
 * a fried-chicken counter.
 */
export function getBrowsingOutlet(phone: string): Outlet | null {
  const row = db
    .prepare(`SELECT browsing_outlet_id AS id FROM customers WHERE phone = ?`)
    .get(phone) as { id: number | null } | undefined;
  if (!row?.id) return null;
  const outlet = outletById(row.id);
  // An outlet withdrawn mid-conversation stops being browsable.
  return outlet && outlet.active ? outlet : null;
}

export function setBrowsingOutlet(phone: string, outletId: number | null): void {
  // Touch-insert first: a customer may pick a restaurant before we hold any
  // other detail about them, and there would be no row to update.
  db.prepare(
    `INSERT INTO customers (phone, created_at, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO NOTHING`,
  ).run(phone, nowIso(), nowIso());
  db.prepare(`UPDATE customers SET browsing_outlet_id = ?, updated_at = ? WHERE phone = ?`).run(
    outletId,
    nowIso(),
    phone,
  );
}

/**
 * The restaurant whose code this phone scanned, while the scan is still worth
 * something.
 *
 * ONE COMMAND, NOT THE KITCHEN'S KEYS. What this allows is `deliver ...` for
 * that restaurant and nothing else — see `src/outlet-uplift.ts`. The window
 * is why the time is stored at all: a sticker on a wall can be photographed
 * by anybody who walks past it, so the phone that scanned is trusted for a
 * shift and then is a stranger again.
 *
 * An outlet withdrawn since the scan stops counting, exactly as a browsable
 * one does.
 */
export function noteUpliftOutlet(phone: string, outletId: number | null): void {
  // Touch-insert first: whoever scanned may be a number this shop has never
  // held a single detail about, and there would be no row to update.
  db.prepare(
    `INSERT INTO customers (phone, created_at, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO NOTHING`,
  ).run(phone, nowIso(), nowIso());
  db.prepare(
    `UPDATE customers SET uplift_outlet_id = ?, uplift_outlet_at = ?, updated_at = ?
      WHERE phone = ?`,
  ).run(outletId, outletId === null ? '' : nowIso(), nowIso(), phone);
}

export function upliftOutletFor(phone: string, withinHours: number): Outlet | null {
  const row = db
    .prepare(
      `SELECT uplift_outlet_id AS id, uplift_outlet_at AS at FROM customers WHERE phone = ?`,
    )
    .get(phone) as { id: number | null; at: string } | undefined;
  if (!row?.id || !row.at) return null;
  const scanned = Date.parse(row.at);
  if (!Number.isFinite(scanned)) return null;
  if (Date.now() - scanned > withinHours * 60 * 60 * 1000) return null;
  const outlet = outletById(row.id);
  return outlet && outlet.active ? outlet : null;
}

/* ----------------------------------------------------------------- service */

/**
 * Which service this customer picked for the conversation they are in.
 *
 * Null means they have not chosen yet, which is what makes the opening menu
 * appear. Cleared when the conversation is reset or expires, so every new
 * conversation starts with the welcome.
 */
export function getService(phone: string): string | null {
  const row = db.prepare(`SELECT service FROM customers WHERE phone = ?`).get(phone) as
    | { service: string | null }
    | undefined;
  return row?.service ?? null;
}

/* -------------------------------------------------------- what the shop is */

/**
 * A fact the shop remembers about itself, in the `meta` table.
 *
 * Not a setting and not a customer's: one row, one key, the sort of thing
 * that is discovered at runtime rather than configured. `reset.ts` has used
 * this table since the beginning for whether a reset has run.
 */
export function rememberMeta(key: string, value: string): void {
  db.prepare(
    `INSERT INTO meta (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, value, nowIso());
}

export function readMeta(key: string): string | null {
  const row = db.prepare(`SELECT value FROM meta WHERE key = ?`).get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

const WHATSAPP_NUMBER_KEY = 'whatsapp_display_number';

/**
 * The shop's OWN WhatsApp number, in the form a customer would dial.
 *
 * Needed for one thing: a `wa.me` link, which is what a QR code on a counter
 * redirects to. Nothing else in this codebase has ever needed it, which is
 * why it was never configured - `WHATSAPP_PHONE_NUMBER_ID` is Meta's internal
 * id for the number and cannot be dialled or linked to.
 *
 * LEARNED RATHER THAN CONFIGURED. Every inbound webhook carries it, in
 * `entry[].changes[].value.metadata.display_phone_number`, and it was sitting
 * there unread. So the shop finds out its own number from the first message
 * anybody sends it, and there is no setting for somebody to get wrong, forget
 * when the number changes, or paste with a space in it.
 *
 * `STORE_WHATSAPP_NUMBER` still wins where it is set, because a shop that has
 * just moved numbers should be able to say so without waiting for traffic.
 */
export function whatsappNumber(): string | null {
  const configured = config.store.whatsappNumber.replace(/[^0-9]/g, '');
  if (configured) return configured;
  const learned = (readMeta(WHATSAPP_NUMBER_KEY) ?? '').replace(/[^0-9]/g, '');
  return learned || null;
}

/**
 * Writes down the number a webhook says this is.
 *
 * Only when it CHANGES, so an ordinary message does not write to the database
 * for no reason, and loudly when it changes to something else: a number that
 * has moved is either a migration somebody meant or a webhook arriving from
 * an account nobody expected, and both are worth a line in the log.
 */
export function noteWhatsappNumber(number: string): void {
  const digits = (number ?? '').replace(/[^0-9]/g, '');
  if (!digits) return;
  const had = readMeta(WHATSAPP_NUMBER_KEY);
  if (had === digits) return;
  rememberMeta(WHATSAPP_NUMBER_KEY, digits);
  console.log(
    had
      ? `[shop] its own WhatsApp number changed from ${had} to ${digits}`
      : `[shop] learned its own WhatsApp number: ${digits}`,
  );
}

/* ------------------------------------------------------- taxi place picker */

export type TaxiPicks = { from: string; to: string };

/** The two ends a passenger has tapped out of the place picker so far. */
export function taxiPicks(phone: string): TaxiPicks {
  const row = db
    .prepare(`SELECT taxi_pick_from AS pickFrom, taxi_pick_to AS pickTo FROM customers WHERE phone = ?`)
    .get(phone) as { pickFrom: string | null; pickTo: string | null } | undefined;
  return { from: row?.pickFrom ?? '', to: row?.pickTo ?? '' };
}

/** Writes one end. A blank clears it. */
export function setTaxiPick(phone: string, side: 'from' | 'to', place: string): void {
  // Touch-insert: somebody can tap a place before the shop holds anything
  // else about them, and there would be no row to update.
  db.prepare(
    `INSERT INTO customers (phone, created_at, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO NOTHING`,
  ).run(phone, nowIso(), nowIso());
  const column = side === 'from' ? 'taxi_pick_from' : 'taxi_pick_to';
  db.prepare(`UPDATE customers SET ${column} = ?, updated_at = ? WHERE phone = ?`).run(
    place,
    nowIso(),
    phone,
  );
}

/**
 * Remembers which part of the country they tapped, while a two-step location
 * question is open.
 *
 * Set when a region row is tapped and cleared the moment a place settles.
 * It is what tells the handler whether a typed number means a region off the
 * first screen or a place off the second: the two screens have different
 * lists and the same digits.
 */
export function setTaxiRegion(phone: string, side: 'from' | 'to', region: string): void {
  db.prepare(
    `INSERT INTO customers (phone, created_at, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO NOTHING`,
  ).run(phone, nowIso(), nowIso());
  const column = side === 'from' ? 'taxi_region_from' : 'taxi_region_to';
  db.prepare(`UPDATE customers SET ${column} = ?, updated_at = ? WHERE phone = ?`).run(
    region,
    nowIso(),
    phone,
  );
}

export function taxiRegions(phone: string): { from: string; to: string } {
  const row = db
    .prepare(
      `SELECT taxi_region_from AS f, taxi_region_to AS t FROM customers WHERE phone = ?`,
    )
    .get(phone) as { f: string; t: string } | undefined;
  return { from: row?.f ?? '', to: row?.t ?? '' };
}

/**
 * Which end they are typing, if the shop just asked them to type one.
 *
 * A one-shot: set when "Type the name" is tapped, read and cleared by the
 * next thing they send. It is what lets an address the tariff has never
 * heard of still answer the question — "Lot 5 Public Road" is a perfectly
 * good pickup, it simply cannot be priced.
 */
export function setTypingEnd(phone: string, side: 'from' | 'to' | ''): void {
  db.prepare(
    `INSERT INTO customers (phone, taxi_typing_end, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET taxi_typing_end = excluded.taxi_typing_end,
       updated_at = excluded.updated_at`,
  ).run(phone, side, nowIso(), nowIso());
}

export function typingEnd(phone: string): 'from' | 'to' | '' {
  const row = db.prepare(`SELECT taxi_typing_end AS side FROM customers WHERE phone = ?`).get(phone) as
    | { side: string }
    | undefined;
  return row?.side === 'from' || row?.side === 'to' ? row.side : '';
}

/**
 * Whether this trip's pickup pin has already been asked for.
 *
 * Three different paths settle a pickup - a tapped place, a typed place, and
 * a sentence naming both ends at once - and each of them would ask on its own
 * turn. This is how they agree. `askTheSpotOf` holds the rule; this is only
 * the memory of having obeyed it.
 *
 * NOT "whether a pin arrived". A passenger who was asked and said nothing has
 * answered, and asking again would be the shop not listening. The pin itself
 * is on the parcel draft, and `askTheSpotOf` reads that separately.
 */
export function taxiSpotAsked(phone: string): boolean {
  const row = db
    .prepare(`SELECT taxi_spot_asked AS asked FROM customers WHERE phone = ?`)
    .get(phone) as { asked: number } | undefined;
  return (row?.asked ?? 0) === 1;
}

export function markTaxiSpotAsked(phone: string): void {
  // Touch-insert for the same reason `setTaxiPick` has one: the ask can go
  // out before the shop holds anything else at all about this number.
  db.prepare(
    `INSERT INTO customers (phone, created_at, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO NOTHING`,
  ).run(phone, nowIso(), nowIso());
  db.prepare(`UPDATE customers SET taxi_spot_asked = 1, updated_at = ? WHERE phone = ?`).run(
    nowIso(),
    phone,
  );
}

/**
 * Sends a booked taxi somewhere else.
 *
 * Only the destination, and only before the passenger is in the car — the
 * tool enforces both. The pickup is deliberately not touched here: moving
 * where a car is going is a change of plan, moving where it collects from
 * may belong to a different driver, and the two are not one feature.
 *
 * The old destination and the old fare go into the trail rather than being
 * overwritten quietly, because a passenger who disputes a fare is disputing
 * one of two figures and the shop has to be able to say which was agreed
 * when.
 */
/**
 * Takes a delivery somewhere else.
 *
 * The fee moves with the address, and so does the total: a bag going twice
 * as far costs what twice as far costs, and an order whose address changed
 * while its money did not is a figure the associate has to argue about at a
 * gate.
 *
 * The PIN goes. It was dropped on the old door, and a map link pointing at
 * an address nobody is going to any more is worse than no link at all -
 * which is the one thing on the card an associate would otherwise trust
 * over the words beside it.
 */
export function changeDeliveryAddress(
  orderNo: string,
  address: string,
  zone: string,
  fee: number,
): void {
  const before = findOrder(orderNo);
  if (!before) return;
  const charge = Math.max(0, Math.round(fee));

  db.prepare(
    `UPDATE orders SET address = ?, delivery_zone = ?, delivery_fee = ?,
       total = ? , latitude = NULL, longitude = NULL, location_label = '',
       updated_at = ? WHERE order_no = ?`,
  ).run(address, zone, charge, before.subtotal + charge, nowIso(), orderNo);

  recordEvent(
    orderNo,
    'address changed',
    '',
    `${before.address || 'unstated'} -> ${address}; delivery ${before.deliveryFee} -> ${charge}`,
  );
}

export function changeTaxiDestination(
  orderNo: string,
  destination: string,
  fare: number,
): void {
  const before = findOrder(orderNo);
  db.prepare(
    `UPDATE orders SET address = ?, quoted_fare = ?, latitude = NULL, longitude = NULL,
       location_label = '', updated_at = ? WHERE order_no = ?`,
  ).run(destination, Math.max(0, Math.round(fare)), nowIso(), orderNo);
  recordEvent(
    orderNo,
    'destination changed',
    '',
    before
      ? `${before.address || 'unstated'} -> ${destination}; fare ${before.quotedFare} -> ${Math.round(fare)}`
      : destination,
  );
}

/* ------------------------------------ who is holding a card right now */

/**
 * Writes down that this associate was offered this job, and what it said.
 *
 * Called once per card that actually reached somebody. Replaces any earlier
 * row for the same pair, so a re-offer after a change records the new words
 * rather than leaving the old ones to be compared against for ever.
 */
export function recordOffer(orderNo: string, phone: string): void {
  const order = findOrder(orderNo);
  db.prepare(
    `INSERT INTO job_offers (order_no, phone, sent_at, pickup, destination)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(order_no, phone) DO UPDATE SET
       sent_at = excluded.sent_at,
       pickup = excluded.pickup,
       destination = excluded.destination`,
  ).run(
    orderNo,
    phone.replace(/[^0-9]/g, ''),
    nowIso(),
    order?.pickup?.address ?? '',
    order?.address ?? '',
  );
}

export type JobOffer = { phone: string; sentAt: string; pickup: string; destination: string };

/** Everybody who was offered this job, newest card first. */
export function offersFor(orderNo: string): JobOffer[] {
  return db
    .prepare(
      `SELECT phone, sent_at AS sentAt, pickup, destination FROM job_offers
        WHERE order_no = ? ORDER BY sent_at DESC`,
    )
    .all(orderNo) as unknown as JobOffer[];
}

/**
 * What this associate was shown, if they were shown anything.
 *
 * Used on the acceptance card: somebody who taps a card from ten minutes ago
 * is told if the trip has moved since, because they are agreeing to the trip
 * as it stands and that is not always the trip they read.
 */
export function offerTo(orderNo: string, phone: string): JobOffer | null {
  return (
    (db
      .prepare(
        `SELECT phone, sent_at AS sentAt, pickup, destination FROM job_offers
          WHERE order_no = ? AND phone = ?`,
      )
      .get(orderNo, phone.replace(/[^0-9]/g, '')) as JobOffer | undefined) ?? null
  );
}

/* ------------------------------------------- a pin that arrives late */

/**
 * The taxi this passenger is on right now, if the pin they just sent can
 * still help it.
 *
 * `book_taxi` copies the draft's pickup pin onto the order at the moment of
 * booking and then clears the draft, so a pin that arrives AFTERWARDS went to
 * a fresh draft and never reached the job the chauffeur is holding. The card
 * said "No pin from them" about a pin the shop had in its hand - reported
 * from the live base on TXI-00054, where a Kingston pin was sent and the
 * driver was told there was none.
 *
 * Worse than losing it: the pin sat in the new draft, ready to become the
 * PICKUP of this passenger's next trip. One late pin could mislocate two
 * journeys.
 *
 * Only while it can still be acted on. Once somebody has been collected, a
 * pin for where they were standing is history.
 */
export function taxiAwaitingItsPin(phone: string): OrderRecord | null {
  const row = db
    .prepare(
      `SELECT order_no AS orderNo FROM orders
        WHERE phone = ? AND kind = 'taxi'
          AND status IN ('pending', 'confirmed')
          AND (pickup_lat IS NULL OR pickup_lng IS NULL)
        ORDER BY id DESC LIMIT 1`,
    )
    .get(phone.replace(/[^0-9]/g, '')) as Record<string, unknown> | undefined;
  if (!row) return null;
  return findOrder(String(row.orderNo ?? ''));
}

/**
 * Puts the pin on the trip, which is where it was always meant to go.
 *
 * The ADDRESS is untouched. The words are what the chauffeur was sent to look
 * for and what priced the journey; this adds the exact spot beneath them, the
 * same as a pin that had arrived before the booking.
 */
export function pinTaxiPickup(orderNo: string, pin: { latitude: number; longitude: number }): void {
  db.prepare(
    `UPDATE orders SET pickup_lat = ?, pickup_lng = ?, updated_at = ? WHERE order_no = ?`,
  ).run(pin.latitude, pin.longitude, nowIso(), orderNo);
  recordEvent(orderNo, 'pin updated', '', 'the exact pickup spot, sent after booking');
}

/**
 * Moves where a trip starts from.
 *
 * There was no way to do this at all, and the trip's own pickup column had
 * no UPDATE anywhere in this file: it was written once by the INSERT that
 * created the order and never again. `change_destination` says so in its own
 * description - "this does NOT move the pickup, call request_staff_help" -
 * and that help queue has nobody reading it at a shop with no staff number
 * set, so the request was filed and nothing happened.
 *
 * What the passenger saw was worse than a refusal. The agent, told something
 * it had no tool for, still answered politely - "Campbellville, got it" -
 * and the trip kept the pickup it was booked with. So the chauffeur's offer
 * and their job card both read the first address and the car went to the
 * wrong place, while the passenger stood somewhere else believing it was
 * settled.
 *
 * The pin goes with it. A pickup pin is the exact spot for the OLD address,
 * and keeping it would send the driver to a doorstep in a village the
 * passenger has left - which is the same mistake in a smaller radius. The
 * fare moves too, because a fare is built from both ends.
 */
export function changeTaxiPickup(orderNo: string, pickup: string, fare: number): void {
  const before = findOrder(orderNo);
  db.prepare(
    `UPDATE orders SET pickup_address = ?, pickup_lat = NULL, pickup_lng = NULL,
       quoted_fare = ?, updated_at = ? WHERE order_no = ?`,
  ).run(pickup, Math.max(0, Math.round(fare)), nowIso(), orderNo);
  recordEvent(
    orderNo,
    'pickup changed',
    '',
    before
      ? `${before.pickup?.address || 'unstated'} -> ${pickup}; fare ${before.quotedFare} -> ${Math.round(fare)}`
      : pickup,
  );
}

/**
 * The taxi they already have on the road, if any.
 *
 * book_taxi clears the picker the moment it books, so a passenger who then
 * says "actually, Buxton" looks exactly like one starting a fresh trip —
 * and the typed place was taken as the pickup of a booking that did not
 * exist, asked for its exact spot, and then asked where they were going.
 * They had already said. They were changing it.
 */
/* ------------------------------ a destination the driver has raised */

export type DestProposal = {
  orderNo: string;
  place: string;
  fare: number;
  by: string;
  /** Where exactly, if the customer pinned it before it was put to anybody. */
  lat?: number | null;
  lng?: number | null;
};

/** The shop is waiting for this driver to name a place. */
export function awaitingDestFrom(driverPhone: string): string {
  // Both guards matter. The column's own default is the empty string, so
  // asking about a driver with no number matched EVERY order and handed back
  // whichever came first — a grocery job, in the case that caught this.
  const digits = driverPhone.replace(/[^0-9]/g, '');
  if (!digits) return '';

  const row = db
    .prepare(
      `SELECT order_no AS orderNo FROM orders
        WHERE dest_proposal_by <> '' AND dest_proposal_by = ? LIMIT 1`,
    )
    .get(digits) as { orderNo: string } | undefined;
  return row?.orderNo ?? '';
}

export function askDriverForDest(orderNo: string, driverPhone: string): void {
  db.prepare(`UPDATE orders SET dest_proposal_by = ?, updated_at = ? WHERE order_no = ?`).run(
    driverPhone.replace(/[^0-9]/g, ''),
    nowIso(),
    orderNo,
  );
}

/** What the driver named, and what it comes to, waiting on the passenger. */
export function proposeDestination(orderNo: string, place: string, fare: number): void {
  db.prepare(
    `UPDATE orders SET dest_proposal = ?, dest_proposal_fare = ?, dest_proposal_by = '',
       updated_at = ? WHERE order_no = ?`,
  ).run(place, Math.round(fare), nowIso(), orderNo);
}

export function destProposal(orderNo: string): DestProposal | null {
  const row = db
    .prepare(
      `SELECT order_no AS orderNo, dest_proposal AS place, dest_proposal_fare AS fare,
              dest_proposal_by AS by, dest_proposal_lat AS lat, dest_proposal_lng AS lng
         FROM orders WHERE order_no = ?`,
    )
    .get(orderNo) as
    | { orderNo: string; place: string; fare: number; by: string; lat: number | null; lng: number | null }
    | undefined;
  return row && row.place ? row : null;
}

/**
 * The customer's pin for a place they have asked to be taken to, held
 * against the PROPOSAL.
 *
 * Not on the order. Nothing has changed yet - the associate has not agreed
 * to go there - and a pin written onto the job in the meantime would point
 * them at a door that is not yet the door.
 */
export function setProposalPin(
  orderNo: string,
  pin: { latitude: number; longitude: number } | null,
): void {
  db.prepare(
    `UPDATE orders SET dest_proposal_lat = ?, dest_proposal_lng = ?, updated_at = ?
      WHERE order_no = ?`,
  ).run(pin?.latitude ?? null, pin?.longitude ?? null, nowIso(), orderNo);
}

/** The one a passenger is being asked about, whichever trip it is on. */
export function openProposalFor(phone: string): DestProposal | null {
  const row = db
    .prepare(
      `SELECT order_no AS orderNo, dest_proposal AS place, dest_proposal_fare AS fare,
              dest_proposal_by AS by
         FROM orders WHERE phone = ? AND dest_proposal <> '' ORDER BY id DESC LIMIT 1`,
    )
    .get(phone.replace(/[^0-9]/g, '')) as
    | { orderNo: string; place: string; fare: number; by: string }
    | undefined;
  return row ?? null;
}

/**
 * Stands the question down without touching a proposal already with the
 * passenger.
 *
 * Not clearDestProposal, which wipes both: a driver who asks again while the
 * passenger is still deciding, and then taps something else, must not take
 * the open question off her screen with it.
 */
export function stopAskingDest(orderNo: string): void {
  db.prepare(`UPDATE orders SET dest_proposal_by = '', updated_at = ? WHERE order_no = ?`).run(
    nowIso(),
    orderNo,
  );
}

export function clearDestProposal(orderNo: string): void {
  db.prepare(
    `UPDATE orders SET dest_proposal = '', dest_proposal_fare = -1, dest_proposal_by = '',
       dest_proposal_lat = NULL, dest_proposal_lng = NULL,
       updated_at = ? WHERE order_no = ?`,
  ).run(nowIso(), orderNo);
}

export function liveTaxi(phone: string): OrderRecord | null {
  for (const summary of recentOrders(phone, 5)) {
    const order = findOrder(summary.orderNo);
    if (!order || order.kind !== 'taxi') continue;
    if (order.status === 'pending' || order.status === 'confirmed' || order.status === 'on_the_way') {
      return order;
    }
  }
  return null;
}

export function clearTaxiPicks(phone: string): void {
  db.prepare(
    `UPDATE customers SET taxi_pick_from = '', taxi_pick_to = '', taxi_fare_shown = -1,
       taxi_typing_end = '', taxi_region_from = '', taxi_region_to = '',
       taxi_spot_asked = 0,
       updated_at = ? WHERE phone = ?`,
  ).run(nowIso(), phone);
}

/**
 * Records a fare the shop has actually put in front of this passenger.
 *
 * The companion to `taxiFareShown`: together they are how the shop knows a
 * figure was really quoted, rather than taking a model's word for it. See the
 * column's own note in db/index.ts.
 */
export function setTaxiFareShown(phone: string, fee: number): void {
  db.prepare(
    `INSERT INTO customers (phone, taxi_fare_shown, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET taxi_fare_shown = excluded.taxi_fare_shown,
       updated_at = excluded.updated_at`,
  ).run(phone, Math.max(0, Math.round(fee)), nowIso(), nowIso());
}

/**
 * Remembers that this customer has ALREADY been told the address and the
 * delivery price, so the checkout does not tell them again.
 *
 * See the column's note in db/index.ts.
 */
export function setUsualQuoteShown(phone: string, place: string): void {
  db.prepare(
    `INSERT INTO customers (phone, usual_quote_shown, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET usual_quote_shown = excluded.usual_quote_shown,
       updated_at = excluded.updated_at`,
  ).run(phone.replace(/[^0-9]/gu, ''), String(place ?? '').trim(), nowIso(), nowIso());
}

/** The place already quoted to this customer, or '' if none was. */
export function usualQuoteShown(phone: string): string {
  const row = db
    .prepare(`SELECT usual_quote_shown AS place FROM customers WHERE phone = ?`)
    .get(phone.replace(/[^0-9]/gu, '')) as { place: string } | undefined;
  return (row?.place ?? '').trim();
}

/** Forgets it, so it can only ever silence one telling. */
export function clearUsualQuoteShown(phone: string): void {
  setUsualQuoteShown(phone, '');
}

/** The fare this passenger has been shown, or -1 if none ever was. */
export function taxiFareShown(phone: string): number {
  const row = db
    .prepare(`SELECT taxi_fare_shown AS fee FROM customers WHERE phone = ?`)
    .get(phone.replace(/[^0-9]/g, '')) as { fee: number } | undefined;
  return row?.fee ?? -1;
}

/**
 * Places this passenger has been to or from by taxi before, most recent first.
 *
 * Both ends of every past trip, because somebody collected from Providence
 * last week is as likely to be going back there as leaving from it again. The
 * pickup column and the destination column are read together and deduplicated.
 */
/**
 * The places this passenger uses, the ones they use MOST first.
 *
 * It took the last twenty orders and kept the first two distinct places it
 * met, which is recency and not habit. One unusual trip yesterday evicted
 * the trip somebody makes every morning - and these two rows sit at the top
 * of the picker, where being wrong costs the whole point of them.
 *
 * Counted instead, over every taxi they have taken. Ties go to the hour of
 * the day: a place this passenger uses at about this time is likelier than
 * one they use at the other end of it, because the six o'clock trip and the
 * ten o'clock trip are different trips. Then recency, so a genuine tie shows
 * the one they have seen most lately.
 *
 * Both ends are counted. Where somebody was collected is as good a guess for
 * where they are standing now as where they went is for where they are going.
 */
export function usualTaxiPlaces(phone: string, limit = 2, now = new Date()): string[] {
  const rows = db
    .prepare(
      `SELECT pickup_address AS pickup, address AS destination, created_at AS at
         FROM orders
        WHERE phone = ? AND kind = 'taxi'
        ORDER BY id DESC
        LIMIT 200`,
    )
    .all(phone) as { pickup: string | null; destination: string | null; at: string | null }[];

  // How far round the clock from now, in hours, never more than twelve: one
  // in the morning and eleven at night are two hours apart, not twenty-two.
  const hoursFromNow = (iso: string | null): number => {
    if (!iso) return 12;
    const then = new Date(iso);
    if (Number.isNaN(then.getTime())) return 12;
    const gap = Math.abs(then.getHours() - now.getHours());
    return Math.min(gap, 24 - gap);
  };

  type Tally = { place: string; times: number; nearestHour: number; seen: number };
  const tally = new Map<string, Tally>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    for (const place of [row.destination, row.pickup]) {
      const clean = (place ?? '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      const had = tally.get(key);
      const gap = hoursFromNow(row.at);
      if (had) {
        had.times += 1;
        if (gap < had.nearestHour) had.nearestHour = gap;
      } else {
        // `i` counts down from the newest row, so a smaller one is more
        // recent - which is the order the query already put them in.
        tally.set(key, { place: clean, times: 1, nearestHour: gap, seen: i });
      }
    }
  }

  return [...tally.values()]
    .sort(
      (a, b) =>
        b.times - a.times || a.nearestHour - b.nearestHour || a.seen - b.seen,
    )
    .slice(0, Math.max(0, limit))
    .map((t) => t.place);
}

/**
 * The trips this passenger actually takes, both ends together.
 *
 * A regular does not want to choose two places. They want to tap once: the
 * picker asks where they are, they pick a village, it asks where they are
 * going, they pick another, and all four messages say what the last fifty
 * bookings said. The pair is the thing they repeat, so the pair is what to
 * offer.
 *
 * Counted over every taxi they have taken, most-taken first, ties to the
 * hour of the day and then to recency - the same order as the places above
 * and for the same reasons.
 *
 * Only pairs where BOTH ends are written down. A trip with half an address
 * on it cannot be offered as one tap, because tapping it would book a
 * journey to nowhere.
 */
export function usualTaxiTrips(
  phone: string,
  limit = 2,
  now = new Date(),
): { from: string; to: string; times: number }[] {
  const rows = db
    .prepare(
      `SELECT pickup_address AS pickup, address AS destination, created_at AS at
         FROM orders
        WHERE phone = ? AND kind = 'taxi'
          AND pickup_address IS NOT NULL AND TRIM(pickup_address) <> ''
          AND TRIM(address) <> ''
        ORDER BY id DESC
        LIMIT 200`,
    )
    .all(phone) as { pickup: string; destination: string; at: string | null }[];

  const hoursFromNow = (iso: string | null): number => {
    if (!iso) return 12;
    const then = new Date(iso);
    if (Number.isNaN(then.getTime())) return 12;
    const gap = Math.abs(then.getHours() - now.getHours());
    return Math.min(gap, 24 - gap);
  };

  type Pair = { from: string; to: string; times: number; nearestHour: number; seen: number };
  const tally = new Map<string, Pair>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const from = row.pickup.trim();
    const to = row.destination.trim();
    if (!from || !to) continue;
    // A trip that starts and ends in the same place is not a trip anybody
    // would tap: it is how a pickup gets recorded when the destination was
    // never settled.
    if (from.toLowerCase() === to.toLowerCase()) continue;
    const key = `${from.toLowerCase()}|${to.toLowerCase()}`;
    const had = tally.get(key);
    const gap = hoursFromNow(row.at);
    if (had) {
      had.times += 1;
      if (gap < had.nearestHour) had.nearestHour = gap;
    } else {
      tally.set(key, { from, to, times: 1, nearestHour: gap, seen: i });
    }
  }

  return [...tally.values()]
    .sort(
      (a, b) =>
        b.times - a.times || a.nearestHour - b.nearestHour || a.seen - b.seen,
    )
    .slice(0, Math.max(0, limit))
    .map((t) => ({ from: t.from, to: t.to, times: t.times }));
}

/**
 * The old name, kept because it says what the picker asks for.
 *
 * @deprecated Use `usualTaxiPlaces`. This is the same call; the ordering
 * changed underneath it from recency to habit, which is the point.
 */
export function recentTaxiPlaces(phone: string, limit = 2): string[] {
  return usualTaxiPlaces(phone, limit);
}

/**
 * Everything on file that says WHERE this customer is going, forgotten.
 *
 * The tapped ends of a trip and the pins of a parcel, which are the same two
 * slots: a taxi files its pickup and destination pins in the parcel draft,
 * because a journey is a journey and there is one set of positions per
 * customer. Nothing here touches the pin on the CUSTOMER — that is the door
 * they live at, and it is meant to outlast a visit.
 *
 * Named after the comment that first said it, in the cold-conversation
 * branch: "AND THE POSITIONS, which this did not reset and should always
 * have." That lesson was applied to a conversation going cold and nowhere
 * else, and the places that change SERVICE are the ones that needed it.
 */
export function forgetThePositions(phone: string): void {
  clearTaxiPicks(phone);
  clearParcelDraft(phone);
}

export function setService(phone: string, service: string | null): void {
  // WHAT THEY WERE DOING BEFORE DOES NOT FURNISH WHAT THEY ARE DOING NOW.
  //
  // Reproduced: a half-built parcel with its uplift point pinned on Diamond,
  // then "menu", then Taxi. The taxi picks were cleared and the draft was
  // not, so `nextStep` read the parcel's pin as the taxi's pickup -
  //
  //     const from = picks.from || fromPin('pickup');
  //
  // - and the passenger was never asked where to collect them. Answer the one
  // question they did get and the agent is told "the passenger has given both
  // ends of the trip: pickup *Diamond*, destination *Kitty*. The tariff
  // prices that at $1,800... call book_taxi". They never said Diamond. A
  // chauffeur goes there.
  //
  // IT BELONGS HERE AND NOT AT THE CALLERS. Eleven places change the service
  // and each cleared a different subset: leaving the aisles cleared neither,
  // the checkout menu cleared neither, the service menu cleared the ends but
  // not the pins. One rule in the one function every one of them already
  // calls, so the next way out of a service cannot miss it.
  //
  // Only on a real change. Setting the service it already has is something a
  // flow does to itself mid-order, and must not cost it the places it has
  // collected.
  const before = getService(phone);

  // A customer may choose a service before we know anything else about them.
  db.prepare(
    `INSERT INTO customers (phone, created_at, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO NOTHING`,
  ).run(phone, nowIso(), nowIso());
  db.prepare(
    `UPDATE customers SET service = ?, service_chosen_at = ?, updated_at = ? WHERE phone = ?`,
  ).run(service, service ? nowIso() : null, nowIso(), phone);

  if (before !== service) forgetThePositions(phone);
}

export function setItemSoldOut(sku: string, soldOut: boolean): void {
  db.prepare(`UPDATE products SET sold_out = ?, updated_at = ? WHERE sku = ? COLLATE NOCASE`).run(
    soldOut ? 1 : 0,
    nowIso(),
    sku,
  );
  invalidateSearchIndex();
}

/**
 * The price a kitchen set itself, from its own phone.
 *
 * Stamped as well as stored, so the next import knows to leave it alone and
 * anybody looking at the row can see whose figure it is and when it was
 * set. A price of zero is refused by the caller, not here: free is a thing
 * a shop may genuinely mean, and this function's job is to write down what
 * it was told.
 */
export function setOwnerPrice(sku: string, price: number): void {
  db.prepare(
    `UPDATE products SET price = ?, owner_price_at = ?, updated_at = ? WHERE sku = ? COLLATE NOCASE`,
  ).run(Math.round(price), nowIso(), nowIso(), sku);
  invalidateSearchIndex();
}

/** When the kitchen last set this item's price itself, or '' if never. */
export function ownerPriceAt(sku: string): string {
  const row = db
    .prepare(`SELECT owner_price_at AS at FROM products WHERE sku = ? COLLATE NOCASE`)
    .get(sku) as { at: string } | undefined;
  return row?.at ?? '';
}

/**
 * Ranked catalogue search. The matching itself lives in catalog/search.ts.
 *
 * Kept here as a thin pass-through so callers that only want products are not
 * forced to think about which query words went unanswered.
 */
export function searchProducts(
  query: string,
  category?: string,
  limit = 8,
  scope?: number | null,
): Product[] {
  return searchCatalog(query, category, limit, scope).results;
}

/**
 * A dish's description in the reader's language, or the kitchen's own.
 *
 * THE ENGLISH IS THE FALLBACK AND THAT IS THE POINT. A kitchen is not
 * asked to write its menu four times; most lines have no translation and
 * are shown as written. Where one exists it has been read by somebody,
 * because these lines carry what is NOT in the dish and whether it is
 * vegetarian - things a customer acts on.
 */
export function describedIn(dish: Product, lang: string): string {
  const said =
    lang === 'es' ? dish.description_es :
    lang === 'pt' ? dish.description_pt :
    lang === 'zh' ? dish.description_zh : '';
  return String(said ?? '').trim() || String(dish.description ?? '');
}

export function upsertProduct(p: {
  sku: string;
  name: string;
  description: string;
  /**
   * The same line in the other three languages, where the kitchen has sent
   * one. Blank is normal and means the English stands: a kitchen is not
   * asked to write its menu four times.
   */
  descriptionEs?: string;
  descriptionPt?: string;
  descriptionZh?: string;
  category: string;
  unit: string;
  price: number;
  stock: number;
  active: number;
  keywords: string;
  imageUrl?: string;
  /**
   * Which shop stocks it. Omitted, the row goes to the house grocery — the
   * importer for a plain product list names no shop, and a product belonging
   * to none of them would be invisible to every search.
   */
  outletId?: number | null;
  options?: string;
  /** 0 for anything cooked to order; see availability.ts. */
  trackStock?: number;
}): void {
  db.prepare(
    `INSERT INTO products
       (sku, name, description, description_es, description_pt, description_zh,
        category, unit, price, stock, active, keywords, image_url,
        outlet_id, options, track_stock, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(sku) DO UPDATE SET
       name = excluded.name, description = excluded.description,
       -- A BLANK DOES NOT WIPE ONE THAT IS THERE. A kitchen editing a price
       -- from its phone sends no translations, and an import that took the
       -- blank literally would clear work somebody had checked.
       description_es = CASE WHEN excluded.description_es != '' THEN excluded.description_es
                             ELSE products.description_es END,
       description_pt = CASE WHEN excluded.description_pt != '' THEN excluded.description_pt
                             ELSE products.description_pt END,
       description_zh = CASE WHEN excluded.description_zh != '' THEN excluded.description_zh
                             ELSE products.description_zh END,
       category = excluded.category,
       unit = excluded.unit,
       -- THE OWNER'S PRICE WINS. Everything else in the row is the shop's
       -- to restate; this one column belongs to the kitchen the moment the
       -- kitchen sets it from its own phone. See owner_price_at.
       price = CASE WHEN products.owner_price_at != '' THEN products.price ELSE excluded.price END,
       stock = excluded.stock,
       active = excluded.active, keywords = excluded.keywords,
       image_url = excluded.image_url, outlet_id = excluded.outlet_id,
       options = excluded.options, track_stock = excluded.track_stock,
       updated_at = excluded.updated_at`,
  ).run(
    p.sku,
    p.name,
    p.description,
    p.descriptionEs ?? '',
    p.descriptionPt ?? '',
    p.descriptionZh ?? '',
    p.category,
    p.unit,
    p.price,
    p.stock,
    p.active,
    p.keywords,
    p.imageUrl ?? '',
    p.outletId ?? houseGroceryId(),
    p.options ?? '',
    p.trackStock ?? 1,
    nowIso(),
  );
  invalidateSearchIndex();
}

/** How much of the catalogue has a photo — the number that tells you if it is worth using. */
export function photoCoverage(): { withPhoto: number; total: number } {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN image_url != '' THEN 1 ELSE 0 END) AS withPhoto
       FROM products WHERE active = 1`,
    )
    .get() as { total: number; withPhoto: number | null };
  return { withPhoto: row.withPhoto ?? 0, total: row.total };
}

/**
 * Active menu items, as distinct from grocery stock.
 *
 * Joined to the outlet rather than testing for one. Every product has a shop
 * now, so "belongs to an outlet" counts the groceries this is meant to exclude.
 */
export function menuItemCount(): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM products p
         JOIN outlets o ON o.id = p.outlet_id
        WHERE p.active = 1 AND o.kind = 'restaurant'`,
    )
    .get() as { n: number };
  return row.n;
}

export function productCount(): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM products WHERE active = 1`).get() as {
    n: number;
  };
  return row.n;
}

/* ---------------------------------------------------------------- customers */

type CustomerRow = {
  phone: string;
  name: string | null;
  address: string | null;
  contact_phone: string | null;
  latitude: number | null;
  longitude: number | null;
  location_label: string | null;
  location_pinned_at: string | null;
  delivery_zone: string | null;
};

const CUSTOMER_COLUMNS =
  'phone, name, address, contact_phone, latitude, longitude, location_label, location_pinned_at, delivery_zone';

export function getCustomer(phone: string): Customer {
  const row = db
    .prepare(`SELECT ${CUSTOMER_COLUMNS} FROM customers WHERE phone = ?`)
    .get(phone) as CustomerRow | undefined;
  if (!row) {
    return { phone, name: null, address: null, contactPhone: null, location: null, deliveryZone: '' };
  }
  return {
    phone: row.phone,
    // TIDIED ON THE WAY OUT AS WELL AS IN.
    //
    // The writers tidy what arrives from today; this is for what is
    // already stored. A live record held "Shawn. Harry" and printed it on
    // a job card, and nothing rewrites a name once it is down - so
    // without this the only customers who get a clean card are the ones
    // who happen to give their name again. Others are in there and nobody
    // would know. See `tidyPersonName`; an initial and a title keep their
    // stop.
    name: row.name === null ? null : tidyPersonName(row.name),
    address: row.address,
    contactPhone: row.contact_phone,
    location: pinFromRow(row),
    deliveryZone: row.delivery_zone ?? '',
  };
}

/**
 * Records the pin the customer just shared, replacing any earlier one.
 *
 * Written straight from the channel rather than through the agent: the
 * coordinates arrive as structured data from WhatsApp, and asking a language
 * model to copy nine significant figures into a tool call is a transcription
 * error waiting to put a delivery in the wrong street.
 */
/**
 * Remembers what language a customer writes in.
 *
 * Only ever set from something they actually wrote, never guessed, and never
 * cleared by a message that gives nothing away - "ok" is not evidence that
 * somebody has switched to English.
 */
/** The customer's own words, in English, written beside the originals. */
export function setEnglishNotes(
  orderNo: string,
  notes: { delivery?: string; kitchen?: string },
): void {
  db.prepare(
    `UPDATE orders SET delivery_note_en = COALESCE(?, delivery_note_en),
       kitchen_note_en = COALESCE(?, kitchen_note_en), updated_at = ?
     WHERE order_no = ?`,
  ).run(notes.delivery ?? null, notes.kitchen ?? null, nowIso(), orderNo);
}

/* --------------------------------- the shop's own checkout, step by step */

/** Where they have got to, or '' when they are not in it. */
export function checkoutStep(phone: string): string {
  const row = db.prepare(`SELECT checkout_step FROM customers WHERE phone = ?`).get(phone) as
    | { checkout_step: string }
    | undefined;
  return row?.checkout_step ?? '';
}

export function setCheckoutStep(phone: string, step: string): void {
  getCustomer(phone);
  db.prepare(`UPDATE customers SET checkout_step = ?, updated_at = ? WHERE phone = ?`).run(
    step,
    nowIso(),
    phone,
  );
}

/** The doorstep note, parked until there is an order to write it on. */
export function checkoutNote(phone: string): string {
  const row = db.prepare(`SELECT checkout_note FROM customers WHERE phone = ?`).get(phone) as
    | { checkout_note: string }
    | undefined;
  return row?.checkout_note ?? '';
}

export function setCheckoutNote(phone: string, note: string): void {
  getCustomer(phone);
  db.prepare(`UPDATE customers SET checkout_note = ?, updated_at = ? WHERE phone = ?`).run(
    note.slice(0, 120),
    nowIso(),
    phone,
  );
}

/* ------------------------- a pin owed for an address that changed */

/** The order this customer is being asked to pin, or ''. */
export function pinWantedFor(phone: string): string {
  const row = db.prepare(`SELECT pin_wanted_for FROM customers WHERE phone = ?`).get(phone) as
    | { pin_wanted_for: string }
    | undefined;
  return row?.pin_wanted_for ?? '';
}

export function wantPinFor(phone: string, orderNo: string): void {
  getCustomer(phone);
  db.prepare(`UPDATE customers SET pin_wanted_for = ?, updated_at = ? WHERE phone = ?`).run(
    orderNo,
    nowIso(),
    phone,
  );
}


/* ------------------------------------------------- where the saved door is */

/**
 * Records which place the customer's saved address and pin belong to.
 *
 * Written when a door is settled during checkout — a street typed for Mocha,
 * or a pin sent while Mocha was the chosen place. It is what lets the next
 * order ask "is this door even in the village they just chose?" instead of
 * assuming it is.
 */
export function setAddressZone(phone: string, place: string): void {
  db.prepare(
    `INSERT INTO customers (phone, name, address, address_zone, created_at, updated_at)
     VALUES (?, '', '', ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET address_zone = excluded.address_zone,
       updated_at = excluded.updated_at`,
  ).run(phone, place.slice(0, 80), nowIso(), nowIso());
}

/** The place the saved ADDRESS is in, or '' where nobody has recorded one. */
export function addressZone(phone: string): string {
  const row = db.prepare(`SELECT address_zone AS z FROM customers WHERE phone = ?`).get(phone) as
    | { z: string }
    | undefined;
  return row?.z ?? '';
}

/**
 * The place the saved PIN was sent for, recorded separately from the
 * address's because the two travel apart: a customer can give a street for
 * one village while the pin on file was dropped in another.
 */
export function setPinZone(phone: string, place: string): void {
  db.prepare(
    `INSERT INTO customers (phone, name, address, pin_zone, created_at, updated_at)
     VALUES (?, '', '', ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET pin_zone = excluded.pin_zone,
       updated_at = excluded.updated_at`,
  ).run(phone, place.slice(0, 80), nowIso(), nowIso());
}

export function pinZone(phone: string): string {
  const row = db.prepare(`SELECT pin_zone AS z FROM customers WHERE phone = ?`).get(phone) as
    | { z: string }
    | undefined;
  return row?.z ?? '';
}
/**
 * A pin written onto ONE order, and nowhere else: where it is going NOW.
 *
 * Not onto the customer. An address that changed for this delivery - a
 * friend's house, an office, somewhere they happen to be this afternoon - is
 * not where they live, and saving it as their own would redirect next week's
 * shopping to it.
 *
 * Also marks it as the recipient's, which is what rescues a redirected
 * parcel. A parcel to somebody else shows a link only when the pin is known
 * to be for THAT door — otherwise the buyer's own saved pin would send an
 * associate confidently to the wrong house. But a pin that arrives after
 * the order was placed, in answer to "send the exact spot for the new
 * address", is a pin for the new door by definition; left unmarked, it was
 * stored, hidden, and the associate was told ⚠️ NO PIN while the door sat
 * on the record.
 */
export function setOrderPin(
  orderNo: string,
  pin: { latitude: number; longitude: number; label?: string },
): void {
  db.prepare(
    `UPDATE orders SET latitude = ?, longitude = ?, location_label = ?, recipient_pin = 1,
       updated_at = ?
      WHERE order_no = ?`,
  ).run(pin.latitude, pin.longitude, (pin.label ?? '').slice(0, 80), nowIso(), orderNo);
  recordEvent(orderNo, 'pin updated', '', pin.label ?? '');
}

export function setCustomerLanguage(phone: string, language: string): void {
  // Upsert, because a language is usually learned from somebody's very first
  // message - before they have given a name or an address, and so before
  // there is a row to update.
  db.prepare(
    `INSERT INTO customers (phone, name, address, language, created_at, updated_at)
     VALUES (?, '', '', ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET language = excluded.language, updated_at = excluded.updated_at`,
  ).run(phone, language, nowIso(), nowIso());
}

/**
 * The language they PICKED, off the opening screen.
 *
 * Recorded apart from the one detected in passing, because the two answer
 * different questions. Detection answers "what are they writing in", and is
 * a guess worth replacing the moment a better one comes along. This answers
 * "have they been asked", and the answer is yes forever: the screen is shown
 * once, on first contact, and a customer who has chosen must never be made
 * to choose again.
 */
export function chooseLanguage(phone: string, language: string): void {
  // An upsert, and it has to be. This is answered on a stranger's SECOND
  // message, before they have given a name or an address, and there is a row
  // for them only if something they wrote happened to give their language
  // away first. An UPDATE here matched nothing for anybody who opened with
  // "hi" — the tap was accepted, the menu came back in English, and the
  // screen would have asked them again.
  const now = nowIso();
  db.prepare(
    // `language_assumed` is cleared here and nowhere else: the moment a
    // customer says which language themselves, whatever was read off their
    // words stops being a guess, and the welcome must stop offering a way out
    // of one. Set it again AFTER this call, never before.
    `INSERT INTO customers (phone, name, address, language, language_chosen_at, created_at, updated_at)
     VALUES (?, '', '', ?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET language = excluded.language,
       language_chosen_at = excluded.language_chosen_at, language_assumed = 0,
       -- AND THE MENU LINK IS OWED AGAIN. They have only ever been handed it
       -- in a language they were not reading; the welcome comes back in the
       -- one they chose, and the line under it should too.
       menu_link_for = NULL,
       updated_at = excluded.updated_at`,
  ).run(phone, language, now, now, now);
}

/**
 * Keeps what a customer said while the language screen was in front of them.
 *
 * An upsert for the same reason as the choice itself: this happens on a
 * stranger's first message, before there is a row for them.
 */
export function parkMessage(phone: string, text: string): void {
  const said = String(text ?? '').trim().slice(0, 1000);
  if (!said) return;
  const now = nowIso();
  db.prepare(
    `INSERT INTO customers (phone, name, address, parked_text, created_at, updated_at)
     VALUES (?, '', '', ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET parked_text = excluded.parked_text,
       updated_at = excluded.updated_at`,
  ).run(phone, said, now, now);
}

/**
 * Hands it back, once.
 *
 * Cleared as it is read, so a parked message can be replayed exactly one
 * time. Anything else risks a message that answers itself for ever.
 */
export function takeParkedMessage(phone: string): string {
  const row = db
    .prepare(`SELECT parked_text FROM customers WHERE phone = ?`)
    .get(phone) as { parked_text?: string } | undefined;
  const said = (row?.parked_text ?? '').trim();
  if (said) {
    db.prepare(`UPDATE customers SET parked_text = '' WHERE phone = ?`).run(phone);
  }
  return said;
}

/**
 * Writes down that the screen has been put to them.
 *
 * The screen keeps coming back until it is answered, and this is what makes
 * that possible without catching everybody: a customer of long standing has
 * never been asked, so the question never starts for them. An upsert for the
 * same reason as the choice — this happens on a stranger's first message,
 * before there is anything else to know about them.
 */
export function markLanguageAsked(phone: string): void {
  const now = nowIso();
  db.prepare(
    `INSERT INTO customers (phone, name, address, language_asked_at, created_at, updated_at)
     VALUES (?, '', '', ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET
       language_asked_at = CASE WHEN customers.language_asked_at = ''
         THEN excluded.language_asked_at ELSE customers.language_asked_at END,
       updated_at = excluded.updated_at`,
  ).run(phone, now, now, now);
}

/** Whether the screen has ever been put to them. */
export function languageAsked(phone: string): boolean {
  const row = db.prepare(`SELECT language_asked_at FROM customers WHERE phone = ?`).get(phone) as
    | { language_asked_at: string }
    | undefined;
  return (row?.language_asked_at ?? '') !== '';
}

/**
 * The language was READ OFF THEIR OWN WORDS, not answered by them.
 *
 * Set when somebody arrives by scanning a restaurant's code: they have
 * already said what they want, and a language screen carrying a different
 * company's name is the wrong first thing to show them. The welcome that
 * follows says in one line how to switch, which is the whole reason this is
 * written down rather than guessed at silently.
 */
export function markLanguageAssumed(phone: string): void {
  db.prepare(`UPDATE customers SET language_assumed = 1, updated_at = ? WHERE phone = ?`).run(
    nowIso(),
    phone,
  );
}

/** Whether it was assumed, so the welcome offers the way out of a wrong one. */
export function languageAssumed(phone: string): boolean {
  const row = db.prepare(`SELECT language_assumed AS n FROM customers WHERE phone = ?`).get(phone) as
    | { n: number }
    | undefined;
  return (row?.n ?? 0) === 1;
}

/**
 * The way out has been said, so it is not said again.
 *
 * ONE FOOTNOTE, NOT A REFRAIN. The line belongs under the first thing the
 * shop says after a guess; repeating it under every later message reads like
 * a shop that does not believe the customer can read.
 */
export function clearLanguageAssumed(phone: string): void {
  db.prepare(`UPDATE customers SET language_assumed = 0, updated_at = ? WHERE phone = ?`).run(
    nowIso(),
    phone,
  );
}

/** Whether they have ever answered the opening screen. */
export function languageChosen(phone: string): boolean {
  const row = db.prepare(`SELECT language_chosen_at FROM customers WHERE phone = ?`).get(phone) as
    | { language_chosen_at: string }
    | undefined;
  return (row?.language_chosen_at ?? '') !== '';
}

/**
 * How many times this number has written to the shop.
 *
 * What makes a first contact first. The inbound message being handled is
 * already logged by the time this is asked, so one is nobody and two is a
 * returning customer.
 */
export function inboundCount(phone: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM message_log WHERE phone = ? AND direction = 'in'`)
    .get(phone) as { n: number } | undefined;
  return row?.n ?? 0;
}

export function customerLanguage(phone: string): string {
  const row = db.prepare(`SELECT language FROM customers WHERE phone = ?`).get(phone) as
    | { language: string }
    | undefined;
  return row?.language ?? '';
}

export function saveLocationPin(phone: string, pin: LocationPin): SavedPin {
  const pinnedAt = nowIso();
  db.prepare(
    `INSERT INTO customers (phone, latitude, longitude, location_label, location_pinned_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET
       latitude = excluded.latitude, longitude = excluded.longitude,
       location_label = excluded.location_label,
       location_pinned_at = excluded.location_pinned_at,
       updated_at = excluded.updated_at`,
  ).run(phone, pin.latitude, pin.longitude, pin.label, pinnedAt, pinnedAt, pinnedAt);
  return { ...pin, pinnedAt };
}

/**
 * Forgets the pin on file, and the village it was recorded for.
 *
 * For somebody who has just said the pin they sent is wrong. Leaving it
 * would have the next question answered by the mistake — and the pin is the
 * one thing on an order that an associate acts on without reading.
 */
export function clearLocationPin(phone: string): void {
  db.prepare(
    `UPDATE customers SET latitude = NULL, longitude = NULL, location_label = '',
       location_pinned_at = '', pin_zone = '', updated_at = ?
      WHERE phone = ?`,
  ).run(nowIso(), phone);
}

export function saveCustomer(
  phone: string,
  fields: { name?: string; address?: string; contactPhone?: string },
): Customer {
  const existing = getCustomer(phone);
  const name = fields.name?.trim() || existing.name;
  const address = fields.address?.trim() || existing.address;
  // Falls back to the WhatsApp number, so there is always a number to ring.
  const contactPhone = fields.contactPhone?.replace(/[^0-9+]/g, '') || existing.contactPhone || phone;

  db.prepare(
    `INSERT INTO customers (phone, name, address, contact_phone, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET
       name = excluded.name, address = excluded.address,
       contact_phone = excluded.contact_phone, updated_at = excluded.updated_at`,
  ).run(phone, name, address, contactPhone, nowIso(), nowIso());
  // The pin is untouched by this write — it is saved from the channel, not here.
  return {
    phone,
    name: name ?? null,
    address: address ?? null,
    contactPhone,
    location: existing.location,
    deliveryZone: existing.deliveryZone,
  };
}

/**
 * Records the delivery zone the customer has just agreed to.
 *
 * Separate from `saveCustomer` on purpose. An address can be taken down from
 * anything the customer says; a zone is a PRICE, and the only thing that may
 * set it is the customer saying yes to the place being read back to them.
 */
export function setDeliveryZone(phone: string, place: string): void {
  db.prepare(
    `INSERT INTO customers (phone, delivery_zone, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET delivery_zone = excluded.delivery_zone,
       updated_at = excluded.updated_at`,
  ).run(phone, place, nowIso(), nowIso());
}

/**
 * Records the delivery charge the customer has just been told and agreed to.
 *
 * The figure, not the place. A parcel is priced from both ends, so what they
 * heard is not always the destination's own fee — and what must be honoured
 * is what they heard.
 */
export function setFeeAgreed(phone: string, fee: number): void {
  db.prepare(
    `INSERT INTO customers (phone, fee_agreed, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET fee_agreed = excluded.fee_agreed,
       updated_at = excluded.updated_at`,
  ).run(phone, Math.max(0, Math.round(fee)), nowIso(), nowIso());
}

/**
 * Forget what was agreed, so the next order is quoted on its own merits.
 *
 * SEPARATE FROM `setFeeAgreed` BECAUSE THAT ONE CANNOT DO IT. It clamps
 * with Math.max(0, ...) - rightly, since no delivery costs less than
 * nothing - and so -1, the "never quoted" value this column was given,
 * cannot be written through it. Passing -1 there stores 0, and 0 does not
 * mean "no fee agreed", it means "FREE DELIVERY AGREED". `place_order`
 * refuses to charge above the agreed figure, so that silent difference is
 * the difference between quoting a $6,700 trip to Parika and giving it
 * away. Found by trying exactly that.
 */
export function clearFeeAgreed(phone: string): void {
  db.prepare(
    `UPDATE customers SET fee_agreed = -1, updated_at = ? WHERE phone = ?`,
  ).run(nowIso(), phone.replace(/[^0-9]/gu, ''));
}

/** What they agreed to pay for delivery, or -1 if nothing was ever quoted. */
export function feeAgreed(phone: string): number {
  const row = db
    .prepare(`SELECT fee_agreed AS fee FROM customers WHERE phone = ?`)
    .get(phone.replace(/[^0-9]/g, '')) as { fee: number } | undefined;
  return row?.fee ?? -1;
}

/* --------------------------------------------------------------------- cart */

/**
 * An outlet may charge its own delivery fee; without one the shop's applies.
 *
 * Free delivery over a threshold is deliberately not extended to restaurant
 * orders: the delivery associate still has to go and collect, and giving that away on a
 * large food order means paying to deliver it.
 */
export function calcDeliveryFee(
  subtotal: number,
  outlet?: Outlet | null,
  /** The zone the customer has agreed to, by name. '' when none has been. */
  zonePlace = '',
): number {
  if (subtotal <= 0) return 0;
  const { deliveryFee, freeDeliveryOver } = config.store;

  // Free delivery is for GROCERIES, and only for groceries.
  //
  // The shop's own shelves, where a big basket is worth carrying for nothing
  // because the margin is the shop's. A restaurant order is somebody else's
  // food: the kitchen keeps the margin and the delivery is the only thing the
  // shop earns on, so giving it away on a large order means working for
  // nothing on the biggest trips of the day. A parcel and a taxi have no
  // goods at all — their fee IS the job.
  //
  // Tested before the zone, so a big enough grocery basket is free wherever
  // it is going. That is deliberate: the threshold is high enough that the
  // basket pays for the distance.
  if (
    freeDeliveryOver > 0 &&
    subtotal >= freeDeliveryOver &&
    outlet?.kind === 'grocery'
  ) {
    return 0;
  }

  // The agreed zone beats everything. It is the only figure the customer has
  // actually said yes to, and it is what the shop will be held to.
  if (zonePlace) {
    const priced = zoneFeeFor(zonePlace);
    if (priced) return priced.fee;
  }

  // A kitchen that sets its own fee, then the shop's flat rate.
  if (outlet && outlet.deliveryFee !== null) return outlet.deliveryFee;
  return deliveryFee;
}

export function getCart(phone: string): CartSummary {
  const rows = db
    .prepare(
      `SELECT p.*, p.image_url AS imageUrl, p.outlet_id AS outletId,
              p.track_stock AS trackStock, p.sold_out AS soldOut,
              c.qty AS cart_qty, c.options AS cart_options
         FROM cart_items c
         JOIN products p ON p.id = c.product_id
        WHERE c.phone = ? ORDER BY c.added_at`,
    )
    .all(phone) as unknown as (Product & { cart_qty: number; cart_options: string })[];

  const lines: CartLine[] = rows.map((r) => {
    const { cart_qty, cart_options, ...product } = r;
    // Recomputed from the spec rather than stored on the line: if the menu's
    // prices change, a cart that is still open should reprice, not hold a
    // figure the kitchen no longer charges.
    const groups = parseOptionSpec(product.options ?? '');
    const picked = cart_options ? cart_options.split(';').flatMap((part) => {
      const labels = part.slice(part.indexOf('=') + 1);
      const group = part.slice(0, part.indexOf('=')).trim();
      return labels.split(',').map((l) => `${group}: ${l.trim()}`);
    }) : [];
    const applied = applySelection(groups, picked);
    const surcharge = applied.ok ? applied.surcharge : 0;
    const unit = product.price + surcharge;

    return {
      product: product as Product,
      qty: cart_qty,
      lineTotal: cart_qty * unit,
      options: cart_options,
      optionsSummary: summariseStored(cart_options),
      surcharge,
    };
  });

  // Every line in a cart belongs to the same outlet, enforced on the way in.
  const outletId = lines.find((l) => l.product.outletId !== null)?.product.outletId ?? null;
  const outlet = outletId === null ? null : outletById(outletId);

  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  const itemCount = lines.reduce((sum, l) => sum + l.qty, 0);
  // Priced to where it is going, as soon as the customer has agreed to where
  // that is - so the total they see while shopping is the total they pay.
  const deliveryFee = calcDeliveryFee(subtotal, outlet, getCustomer(phone).deliveryZone);
  return { lines, itemCount, subtotal, deliveryFee, total: subtotal + deliveryFee, outlet };
}

/**
 * Which outlet the open cart belongs to, without loading the whole thing.
 *
 * Used to refuse a second kitchen before any work is done, and to tell the
 * agent what clearing the cart would cost the customer.
 */
/**
 * Which restaurant's ordering page this customer has already been given.
 *
 * A flag rather than a search of what was said, because the link is appended
 * on the way OUT - after the message is written to the log - so the log it
 * would be searched in never contains it. Measured: the link rode under
 * every message of a conversation, which is the shop nagging.
 */
export function menuLinkGivenFor(phone: string): number | null {
  const row = db.prepare(`SELECT menu_link_for AS id FROM customers WHERE phone = ?`).get(phone) as
    | { id: number | null }
    | undefined;
  return row?.id ?? null;
}

export function rememberMenuLinkGiven(phone: string, outletId: number): void {
  db.prepare(`UPDATE customers SET menu_link_for = ?, updated_at = ? WHERE phone = ?`).run(
    outletId,
    new Date().toISOString(),
    phone,
  );
}

export function cartOutletId(phone: string): number | null {
  const row = db
    .prepare(
      `SELECT p.outlet_id AS outletId FROM cart_items c
         JOIN products p ON p.id = c.product_id
        WHERE c.phone = ? AND p.outlet_id IS NOT NULL LIMIT 1`,
    )
    .get(phone) as { outletId: number } | undefined;
  return row?.outletId ?? null;
}

export function setCartQty(phone: string, productId: number, qty: number, options = ''): void {
  if (qty <= 0) {
    db.prepare(`DELETE FROM cart_items WHERE phone = ? AND product_id = ? AND options = ?`).run(
      phone,
      productId,
      options,
    );
    // Emptied, but perhaps only for a moment: "make that a large" takes the
    // small one out first, and the allergy has to survive the swap. The clock
    // starts here and is read when something next goes in.
    if (!cartTouchedAt(phone)) {
      db.prepare(`UPDATE basket_details SET updated_at = ? WHERE phone = ? AND outlet_key = ?`).run(
        nowIso(), phone, outletKeyOf(productId),
      );
    }
    return;
  }
  const starting = !cartTouchedAt(phone);
  if (starting) forgetStaleDetails(phone, outletKeyOf(productId));
  db.prepare(
    `INSERT INTO cart_items (phone, product_id, options, qty, added_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(phone, product_id, options) DO UPDATE SET qty = excluded.qty`,
  ).run(phone, productId, options, qty, nowIso());
  if (starting) claimWaitingDetails(phone);
}

/**
 * When they last picked a service, or null if they have none.
 *
 * The companion to `cartTouchedAt`, and for the same question: a service
 * chosen a minute ago is a conversation in progress, and one chosen last
 * month is a row in a table.
 */
export function serviceChosenAt(phone: string): Date | null {
  const row = db
    .prepare(`SELECT service_chosen_at AS at FROM customers WHERE phone = ?`)
    .get(phone) as { at: string | null } | undefined;
  if (!row?.at) return null;
  const at = new Date(row.at);
  return Number.isNaN(at.getTime()) ? null : at;
}

/**
 * When this basket was last added to, or null if it is empty.
 *
 * For telling a shop in progress from a basket somebody abandoned. "Has
 * items" cannot tell them apart, and the difference decides whether four
 * digits are a quantity or somebody's delivery code.
 */
export function cartTouchedAt(phone: string): Date | null {
  const row = db
    .prepare(`SELECT added_at FROM cart_items WHERE phone = ? ORDER BY added_at DESC LIMIT 1`)
    .get(phone) as { added_at: string } | undefined;
  if (!row) return null;
  const at = new Date(row.added_at);
  return Number.isNaN(at.getTime()) ? null : at;
}

export function getCartQty(phone: string, productId: number, options = ''): number {
  const row = db
    .prepare(`SELECT qty FROM cart_items WHERE phone = ? AND product_id = ? AND options = ?`)
    .get(phone, productId, options) as { qty: number } | undefined;
  return row?.qty ?? 0;
}

export function clearCart(phone: string): void {
  forgetBasketDetails(phone, NOT_YET);
  forgetBasketDetails(phone);
  db.prepare(`DELETE FROM cart_items WHERE phone = ?`).run(phone);
}

/* ------------------------------------- what a basket carries besides goods */

/**
 * Everything about an order that is not a product, a village or a doorstep.
 *
 * The base's own checkout used to hand `place_order` a payment method and a
 * doorstep note and nothing else, so "allergic to peanuts" was heard, agreed
 * to, and never reached the kitchen.
 */
export type BasketDetails = {
  /** For the people making or packing it, in the customer's words. */
  kitchenNote: string;
  /** ISO, already checked, or ''. */
  deliverAt: string;
  /** Their own words about the time. */
  deliverNote: string;
  recipientName: string;
  recipientPhone: string;
  /** The receiver's door. Never the customer's own, which stays on their record. */
  address: string;
  pin: LocationPin | null;
  /** The village that door is in, or '' when nobody has said yet. */
  doorZone: string;
  useReward: boolean;
};

const NO_DETAILS: BasketDetails = {
  kitchenNote: '', deliverAt: '', deliverNote: '', recipientName: '',
  recipientPhone: '', address: '', pin: null, doorZone: '', useReward: false,
};

/**
 * Said before anything was in the basket, which is when people say it.
 *
 * "I'm allergic to peanuts" is an opening line. It waits here and joins the
 * first basket they start, whichever shop that turns out to be.
 */
const NOT_YET = -1;

function detailsKey(phone: string): number {
  return cartTouchedAt(phone) ? (cartOutletId(phone) ?? 0) : NOT_YET;
}

/** What was waiting becomes this basket's. The newer thing said wins. */
function claimWaitingDetails(phone: string): void {
  const row = db
    .prepare(`SELECT details, updated_at AS at FROM basket_details WHERE phone = ? AND outlet_key = ?`)
    .get(phone, NOT_YET) as { details: string; at: string } | undefined;
  if (!row) return;
  forgetBasketDetails(phone, NOT_YET);
  if (row.at < new Date(Date.now() - DETAILS_KEPT_MS).toISOString()) return;
  const said = Object.fromEntries(
    Object.entries(JSON.parse(row.details) as BasketDetails).filter(([, v]) => Boolean(v)),
  ) as Partial<BasketDetails>;
  saveBasketDetails(phone, said);
}

function outletKeyOf(productId: number): number {
  const row = db.prepare(`SELECT outlet_id AS id FROM products WHERE id = ?`).get(productId) as
    | { id: number | null }
    | undefined;
  return row?.id ?? 0;
}

export function basketDetails(phone: string): BasketDetails {
  const row = db
    .prepare(`SELECT details FROM basket_details WHERE phone = ? AND outlet_key = ?`)
    .get(phone, detailsKey(phone)) as { details: string } | undefined;
  return row ? { ...NO_DETAILS, ...(JSON.parse(row.details) as Partial<BasketDetails>) } : { ...NO_DETAILS };
}

/** Changes only what is given. The rest of what was said still stands. */
export function saveBasketDetails(phone: string, changed: Partial<BasketDetails>): BasketDetails {
  const now = { ...basketDetails(phone), ...changed };
  db.prepare(
    `INSERT INTO basket_details (phone, outlet_key, details, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(phone, outlet_key) DO UPDATE SET details = excluded.details,
       updated_at = excluded.updated_at`,
  ).run(phone, detailsKey(phone), JSON.stringify(now), nowIso());
  return now;
}

/**
 * A new basket does not inherit the last one's allergy, receiver or points.
 *
 * Two hours, which is a slow choice and not a second shop. A basket set aside
 * keeps its details for as long as it is set aside.
 */
const DETAILS_KEPT_MS = 2 * 3600_000;

function forgetStaleDetails(phone: string, key: number): void {
  db.prepare(
    `DELETE FROM basket_details WHERE phone = ? AND outlet_key = ? AND updated_at < ?
        AND NOT EXISTS (SELECT 1 FROM parked_cart_items p
                         WHERE p.phone = basket_details.phone
                           AND p.outlet_key = basket_details.outlet_key)`,
  ).run(phone, key, new Date(Date.now() - DETAILS_KEPT_MS).toISOString());
}

/** Spent with the basket, so the next order starts with none of it. */
function forgetBasketDetails(phone: string, key = detailsKey(phone)): void {
  db.prepare(`DELETE FROM basket_details WHERE phone = ? AND outlet_key = ?`).run(phone, key);
}

/* ------------------------------------------------------------------- orders */

export type PlacedOrder = {
  orderNo: string;
  lines: { name: string; qty: number; unit: string; lineTotal: number }[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  address: string;
  customerName: string;
  paymentMethod: string;
  /** The pin this order goes to, as it stood when the order was placed. */
  location: SavedPin | null;
};

/**
 * Creates the order, decrements stock and empties the cart as one unit, so a
 * failure part-way through can never leave a confirmed order with a stale cart.
 */
/**
 * A four-digit code for one order.
 *
 * `randomInt` rather than `Math.random`, and not derived from the order number
 * in any way: order numbers are sequential and read out loud, so anything
 * computed from one is a code the next customer can work out. This is the one
 * number in the system that has to be unguessable.
 *
 * 1000-9999, so it is always four digits. A code with a leading zero gets
 * written down as three and read back as wrong.
 */
function newDeliveryCode(): string {
  return String(randomInt(1000, 10000));
}

/**
 * The next order number, which never comes round again.
 *
 * It used to be `MAX(id) + 1`, which falls when rows are deleted - so clearing
 * old orders handed the next customer a number somebody else had used, and the
 * history, the backups and the customer's own messages then disagreed about
 * which order was which.
 *
 * The table is AUTOINCREMENT, so SQLite already keeps a high-water mark in
 * `sqlite_sequence` that does not fall on delete. This takes the highest
 * number anything has ever seen - that mark, the rows still present, and the
 * numbers in the event trail, which outlives the orders it describes - and
 * pushes the mark up to it. The id SQLite then assigns is the number in the
 * order's name, so the two never drift apart.
 *
 * Deliberately still resettable: clearing the orders, the events and the
 * sequence row together starts again at ORD-00001, which is a thing a shop may
 * genuinely want. It just cannot happen by accident any more.
 */
/**
 * The three letters in front of a job number, by what the job is.
 *
 * One counter underneath all of them, which is the whole design. Everything
 * an associate or a button sends is the bare number - "7 delivered",
 * `confirm_7` - and that only works while 7 means one job in the whole shop.
 * A counter per service would make TXI-7 and ORD-7 both exist and every
 * shorthand in the place ambiguous at once.
 *
 * TXI rather than TAX: on a receipt, next to a fare, "TAX" reads as a levy.
 *
 * ERR and COL are spoken for by the errand and collection services that have
 * been sketched but not built, so nobody picks those letters for something
 * else in the meantime.
 */
export const ORDER_PREFIX: Record<string, string> = {
  restaurant: 'ORD',
  grocery: 'GRO',
  parcel: 'PCL',
  taxi: 'TXI',
  // A meal the base did not sell, only carried: a restaurant took the order
  // over its own telephone and booked an associate to take it out.
  //
  // ITS OWN KIND BECAUSE THE MONEY IS NOT THE SHOP'S. On an ORD the subtotal
  // is food the base sold, so every penny the associate collects is owed to
  // the base. On an uplift the subtotal is the RESTAURANT's food: the
  // associate collects the meal and the delivery charge together, keeps
  // nothing, hands the meal money back to the restaurant and the delivery
  // charge to the base. Two payees out of one envelope, which is the whole
  // reason this cannot be an ORD with a flag on it.
  uplift: 'UPL',
};

/** The number in a job reference, whatever is in front of it. */
export function orderDigits(reference: string): number {
  const digits = reference.replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}

/**
 * The numeric part of `order_no`, in SQL.
 *
 * Everything after the first dash, cast to an integer — so ORD-00007, TXI-7
 * and a bare 7 all come out as 7. Deliberately not "the last five
 * characters": the padding is a display choice, and orders written before it
 * existed, or by hand, are `ORD-902`. A match that assumed five digits found
 * none of them.
 */
const ORDER_N = `CAST(substr(order_no, instr(order_no, '-') + 1) AS INTEGER)`;

function nextOrderNumber(kind = 'restaurant'): string {
  const seen = db
    .prepare(
      `SELECT MAX(n) AS n FROM (
         SELECT COALESCE(MAX(id), 0) AS n FROM orders
         UNION ALL
         SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'orders'), 0)
         UNION ALL
         -- The number after the dash, not everything after "ORD-".
         -- Stripping one fixed prefix read TXI-00012 as nothing at all, so
         -- the trail stopped counting towards the high-water mark the moment
         -- a second prefix existed - and a shop that cleared its orders but
         -- kept the trail would have handed somebody's old number out again.
         SELECT COALESCE(MAX(${ORDER_N}), 0) FROM order_events
       )`,
    )
    .get() as { n: number | null };
  const high = seen.n ?? 0;

  // Bring the sequence up to that mark, so the id SQLite hands out next is the
  // number in the name. An empty table has no row in sqlite_sequence at all.
  db.prepare(
    `INSERT INTO sqlite_sequence (name, seq)
     SELECT 'orders', ?
      WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'orders')`,
  ).run(high);
  db.prepare(`UPDATE sqlite_sequence SET seq = ? WHERE name = 'orders' AND seq < ?`).run(
    high,
    high,
  );

  return `${ORDER_PREFIX[kind] ?? 'ORD'}-${String(high + 1).padStart(5, '0')}`;
}

export function placeOrder(args: {
  phone: string;
  customerName: string;
  address: string;
  contactPhone: string;
  deliveryNote: string;
  /**
   * For the people making the food. Separate from the doorstep note because
   * they are read by different people in different buildings: a kitchen is
   * shown no address and no telephone number, so a note about a gate is
   * noise to it and a note about an allergy never reached it at all.
   */
  kitchenNote?: string;
  paymentMethod: string;
  /**
   * Where to deliver, or null when the customer could not send a pin and gave
   * a written address instead.
   *
   * Null is allowed reluctantly. A pin is the only unambiguous way to describe
   * a door, and checkout asks for one twice before giving up - but refusing
   * the order outright, which is what this used to do, loses it entirely.
   * There is nobody on the administrative end to take it by hand, so the real
   * choice is a flagged order with a phone call attached, or no order.
   */
  location: SavedPin | null;
  /**
   * Who receives it, when that is not the person who ordered.
   *
   * Parcels have always had this. A food or grocery order sent to somebody
   * else did not, so the associate's card named the buyer and carried the
   * buyer's number - and at the door that is the wrong name and a phone that
   * rings somewhere across town.
   */
  recipientName?: string;
  recipientPhone?: string;
  /** True only when the buyer shared a pin for the RECIPIENT during this order. */
  recipientPinShared?: boolean;
  /**
   * When the customer asked for it, ISO, or absent for as soon as possible.
   *
   * Held on the order and not acted on by a scheduler: the shop decides when
   * to pack, and a grocery order packed five hours early is a bag of warm
   * milk. What the time does is tell the people doing the work when it is
   * wanted.
   */
  deliverAt?: string;
  /** Their own words about it — "before 6", "after work". */
  deliverNote?: string;
  /**
   * Spend the customer's reward points on this order, if they have enough.
   *
   * Asked for rather than applied automatically. A customer saving for
   * something must be able to buy a bag of rice without their five hundred
   * dollars being spent on it, and a reward taken without being asked for is
   * one the shop will be arguing about at the door.
   */
  useReward?: boolean;
}): PlacedOrder {
  const cart = getCart(args.phone);
  if (cart.lines.length === 0) throw new Error('Cart is empty.');

  db.exec('BEGIN IMMEDIATE');
  try {
    // The balance is read inside the transaction and spent inside it too, so
    // the order and the points that paid for it stand or fall together. Read
    // outside, two orders placed in the same breath would both see the same
    // five hundred dollars and both spend it.
    const banked = args.useReward ? pointsBalance(args.phone) : 0;
    // Never more than the order itself. A $500 reward against a $300 order
    // would hand money back, and the shop is not a bank.
    const rewardValue = Math.min(rewardsIn(banked) > 0 ? REWARD_VALUE : 0, cart.total);
    const rewardPoints = rewardValue > 0 ? REWARD_POINTS : 0;

    // Re-check availability inside the transaction; the catalogue may have moved
    // since the search, and a kitchen may have sold out mid-conversation.
    for (const line of cart.lines) {
      const fresh = db
        .prepare(
          `SELECT name, stock, track_stock AS trackStock, sold_out AS soldOut
             FROM products WHERE id = ? AND active = 1`,
        )
        .get(line.product.id) as
        | { name: string; stock: number; trackStock: number; soldOut: number }
        | undefined;
      if (!fresh) throw new Error(`${line.product.name} is no longer available.`);
      if (fresh.soldOut) throw new Error(`${fresh.name} has sold out.`);
      if (fresh.trackStock && fresh.stock < line.qty) {
        throw new Error(
          `Only ${fresh.stock} x ${fresh.name} left in stock (the cart asks for ${line.qty}).`,
        );
      }
    }

    // The kind decides the prefix, so it is worked out here rather than in
    // the INSERT below - the same expression, read once.
    const kind = cart.outlet?.kind === 'grocery' ? 'grocery' : 'restaurant';
    const orderNo = nextOrderNumber(kind);

    const info = db
      .prepare(
        `INSERT INTO orders
           (order_no, phone, customer_name, address, contact_phone, delivery_note,
            latitude, longitude, location_label,
            outlet_id, outlet_name, pickup_address, pickup_lat, pickup_lng, prep_minutes,
            kind, delivery_code, recipient_name, recipient_phone, recipient_pin,
            delivery_zone, deliver_at, deliver_note,
            subtotal, delivery_fee, total, payment_method, status, created_at,
            reward_points, reward_value)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      )
      .run(
        orderNo,
        args.phone,
        args.customerName,
        args.address,
        args.contactPhone,
        args.deliveryNote,
        args.location?.latitude ?? null,
        args.location?.longitude ?? null,
        args.location?.label ?? '',
        // Where the food is cooked, copied onto the row rather than read back
        // off the outlet later. An outlet that moves premises next month must
        // not relocate a collection that already happened.
        cart.outlet?.id ?? null,
        cart.outlet?.name ?? '',
        cart.outlet?.pickupAddress ?? '',
        cart.outlet?.pickupLat ?? null,
        cart.outlet?.pickupLng ?? null,
        cart.outlet?.prepMinutes ?? 0,
        // What this order IS, written down rather than left to the column
        // default. Without it every restaurant order was filed as a grocery
        // one: the outlet name was right, so nothing broke, but counting
        // orders by service answered the wrong question and the archive
        // carried the wrong label for good.
        //
        // Read from the shop's kind, never from whether there is a shop. Every
        // cart has one now, and the older test — `cart.outlet ? ...` — filed
        // every grocery order as a restaurant order the moment groceries
        // became shops. The label is permanent, so getting it wrong here is
        // not a display bug; it is the archive saying something untrue.
        kind,
        // Written at placing time, not at dispatch. One code per order for its
        // whole life, so a retried or re-sent message carries the same digits
        // as the first one - a customer holding two different codes has no
        // code at all.
        newDeliveryCode(),
        (args.recipientName ?? '').trim(),
        (args.recipientPhone ?? '').replace(/[^0-9]/g, ''),
        args.recipientPinShared ? 1 : 0,
        // The zone it was charged under, copied onto the row. A tariff edited
        // next month must not rewrite what this delivery cost.
        getCustomer(args.phone).deliveryZone,
        args.deliverAt ?? '',
        args.deliverNote ?? '',
        cart.subtotal,
        cart.deliveryFee,
        // NET of the reward. Everything downstream - the cash the associate
        // collects, the day's takings, the backup - reads this one figure, so
        // storing it gross would have every one of them asking for money the
        // customer does not owe.
        cart.total - rewardValue,
        args.paymentMethod,
        nowIso(),
        rewardPoints,
        rewardValue,
      );

    const orderId = Number(info.lastInsertRowid);

    // Written separately rather than threaded through a thirty-argument
    // insert, where one misplaced comma silently shifts every column after
    // it. It belongs to the same transaction either way.
    if ((args.kitchenNote ?? '').trim()) {
      db.prepare(`UPDATE orders SET kitchen_note = ? WHERE id = ?`).run(
        args.kitchenNote!.trim().slice(0, 120),
        orderId,
      );
    }
    const insertItem = db.prepare(
      `INSERT INTO order_items (order_id, sku, name, unit, options, qty, unit_price, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const decStock = db.prepare(
      `UPDATE products SET stock = stock - ? WHERE id = ? AND track_stock = 1`,
    );

    for (const line of cart.lines) {
      insertItem.run(
        orderId,
        line.product.sku,
        line.product.name,
        line.product.unit,
        line.options,
        line.qty,
        // The unit price carries the options surcharge, so the line total on the
        // order matches what the customer was quoted and what the delivery associate collects.
        line.product.price + line.surcharge,
        line.lineTotal,
      );
      // Guarded in SQL as well as here: a menu item has no quantity to decrement
      // and driving its stock negative would make it look out of stock forever.
      if (line.product.trackStock) decStock.run(line.qty, line.product.id);
    }

    // The points that paid for it, written in the same transaction as the
    // order. A reward printed on a receipt and never taken off a balance is
    // five hundred dollars the shop gives away every time that customer
    // orders.
    if (rewardPoints > 0) {
      db.prepare(
        `INSERT OR IGNORE INTO points_ledger (phone, order_no, points, reason, created_at)
         VALUES (?, ?, ?, 'spent', ?)`,
      ).run(args.phone.replace(/[^0-9]/g, ''), orderNo, -rewardPoints, nowIso());
    }

    forgetBasketDetails(args.phone);
    db.prepare(`DELETE FROM cart_items WHERE phone = ?`).run(args.phone);
    db.exec('COMMIT');
    // Stock moved, and stock affects ranking — the next search should see it.
    recordEvent(
      orderNo,
      'placed',
      '',
      `${cart.outlet ? cart.outlet.name : 'grocery'}, ${cart.lines.length} line(s)`,
    );
    invalidateSearchIndex();

    return {
      orderNo,
      lines: cart.lines.map((l) => ({
        name: l.product.name,
        qty: l.qty,
        unit: l.product.unit,
        lineTotal: l.lineTotal,
      })),
      subtotal: cart.subtotal,
      deliveryFee: cart.deliveryFee,
      total: cart.total,
      address: args.address,
      customerName: args.customerName,
      paymentMethod: args.paymentMethod,
      location: args.location,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function recentOrders(phone: string, limit = 5) {
  const orders = db
    .prepare(`SELECT * FROM orders WHERE phone = ? ORDER BY id DESC LIMIT ?`)
    .all(phone, limit) as unknown as {
    id: number;
    order_no: string;
    total: number;
    status: string;
    created_at: string;
    updated_at: string;
  }[];

  return orders.map((o) => ({
    orderNo: o.order_no,
    total: o.total,
    status: o.status,
    placedAt: o.created_at,
    // Empty on orders placed before the column existed, and on any order whose
    // status has never been touched. Callers fall back to placedAt.
    statusChangedAt: o.updated_at || o.created_at,
    items: db
      .prepare(`SELECT name, qty, unit, line_total FROM order_items WHERE order_id = ?`)
      .all(o.id) as unknown as { name: string; qty: number; unit: string; line_total: number }[],
  }));
}


/**
 * The last delivery this customer actually took: the zone it was charged
 * under, and what it cost them.
 *
 * Not the zone saved on their record. That one is where they usually are,
 * and it goes stale the moment a delivery is sent somewhere else — which is
 * exactly when the points line is printed. A customer who had ORD-00005
 * redirected to Stanleytown was told how many more deliveries to Uitvlugt it
 * would take, naming a village they had just moved the order away from.
 *
 * Taxis are left out: a fare is not a delivery charge, and "two more
 * deliveries to Diamond" priced off a ride across town is a different number
 * about a different thing.
 */
export function lastDeliveryTo(phone: string): { zone: string; fee: number } | null {
  const row = db
    .prepare(
      `SELECT delivery_zone AS zone, delivery_fee AS fee FROM orders
        WHERE phone = ?
          AND status = 'delivered'
          AND kind <> 'taxi'
          AND delivery_zone <> ''
          AND delivery_fee > 0
        ORDER BY id DESC LIMIT 1`,
    )
    .get(phone.replace(/[^0-9]/g, '')) as { zone: string; fee: number } | undefined;
  return row ? { zone: row.zone, fee: row.fee } : null;
}
/* ------------------------------------------------------- conversation state */

export function loadHistory(phone: string): { history: unknown[]; updatedAt: string | null } {
  const row = db.prepare(`SELECT history, updated_at FROM conversations WHERE phone = ?`).get(phone) as
    | { history: string; updated_at: string }
    | undefined;
  if (!row) return { history: [], updatedAt: null };
  try {
    const parsed: unknown = JSON.parse(row.history);
    return { history: Array.isArray(parsed) ? parsed : [], updatedAt: row.updated_at };
  } catch {
    return { history: [], updatedAt: row.updated_at };
  }
}

export function saveHistory(phone: string, history: unknown[]): void {
  db.prepare(
    `INSERT INTO conversations (phone, history, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET history = excluded.history, updated_at = excluded.updated_at`,
  ).run(phone, JSON.stringify(history), nowIso());
}

/**
 * Writes an exchange the AGENT never saw into the account it reads.
 *
 * The place picker answers its own taps, so those turns return before the
 * agent is ever called and never reach saveHistory. The agent then opens the
 * next turn on an empty history and behaves exactly as it should on an empty
 * history: it says good evening, introduces the shop, and offers to settle a
 * pickup the passenger chose four taps ago.
 *
 * It is not confused. It is answering from the only account it has, and the
 * account is missing half the conversation. So the half the shop handled is
 * written down here, in the same shape the agent's own turns are stored in.
 *
 * Capped, because this appends outside the agent's own trimming.
 */
export function rememberExchange(phone: string, said: string, replied: string): void {
  if (!said.trim() && !replied.trim()) return;
  const { history } = loadHistory(phone);
  const grown = [
    ...history,
    { role: 'user', content: said.trim() || '(tapped a button)' },
    { role: 'assistant', content: replied.trim() || '(sent a list)' },
  ];
  saveHistory(phone, grown.slice(-40));
}

export function resetConversation(phone: string): void {
  db.prepare(`DELETE FROM conversations WHERE phone = ?`).run(phone);
}

/* ------------------------------------------------------------- housekeeping */

/** Returns true the first time an event id is seen, false on every redelivery. */
export function claimEvent(eventId: string): boolean {
  try {
    db.prepare(`INSERT INTO processed_events (event_id, received_at) VALUES (?, ?)`).run(
      eventId,
      nowIso(),
    );
    return true;
  } catch {
    return false;
  }
}

export function logMessage(
  phone: string,
  direction: 'in' | 'out',
  channel: string,
  body: string,
): void {
  db.prepare(
    `INSERT INTO message_log (phone, direction, channel, body, created_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(phone, direction, channel, body, nowIso());
}

/**
 * Whether WhatsApp will still carry a plain message to this number.
 *
 * Meta only allows free-form messages within 24 hours of that number's last
 * message TO the shop; outside it, nothing but an approved template gets
 * through. A customer is almost never a problem — they just messaged to order,
 * so the window is open by definition. A kitchen is the opposite: it has no
 * reason to message the shop each morning, so the first ticket of the day
 * routinely lands on a shut window.
 *
 * Read from the inbound log, which is written for every sender before routing,
 * so it covers kitchens and associates as well as customers. A tapped button
 * counts as an inbound message, which is what makes the template worth sending.
 *
 * An hour of margin is taken off, because the window is measured by Meta from
 * its own receipt time, and a send that loses a race with the deadline fails
 * for a reason nobody can see afterwards.
 */
export function serviceWindowOpen(phone: string, marginMinutes = 60): boolean {
  const row = db
    .prepare(
      `SELECT created_at FROM message_log
        WHERE phone = ? AND direction = 'in'
        ORDER BY id DESC LIMIT 1`,
    )
    .get(phone) as { created_at: string } | undefined;
  if (!row) return false;

  const age = Date.now() - new Date(row.created_at).getTime();
  if (!Number.isFinite(age)) return false;
  return age < (24 * 60 - marginMinutes) * 60_000;
}

/**
 * What the customer themselves has written lately, newest first.
 *
 * For the delivery-time rule, which treats their own words as the authority
 * for a time filed against their order. Their side only: what the shop said
 * is not evidence of what they asked for, and reading the shop's own
 * suggestion back as permission is the whole fault being guarded against.
 */
export function recentCustomerWords(phone: string, limit = 8): string[] {
  return (
    db
      .prepare(
        `SELECT body FROM message_log
          WHERE phone = ? AND direction = 'in'
          ORDER BY id DESC LIMIT ?`,
      )
      .all(phone, limit) as { body: string }[]
  ).map((r) => r.body);
}

/**
 * Every figure the base's own tools have worked out for this customer.
 *
 * THE LEDGER THE MONEY RAIL READS. Twice now a correct answer has been
 * deleted because the rail could not see where the figure came from: a fare
 * the tariff worked out two turns earlier, and a parcel price the base worked
 * out in the turn before the customer asked for it and never printed. Both
 * were right to the dollar. What reached the customer was a shop declining to
 * say what something costs until they commit.
 *
 * A figure in here is one a tool of this base produced, which is the whole
 * test the rail is for. Staleness is a different question and belongs to the
 * prompt and the re-quote, not to deleting a sentence: a customer left with
 * no answer is worse off than one given last week's figure.
 */
export function logBaseFigures(phone: string, figures: readonly number[]): void {
  if (figures.length === 0) return;
  const now = new Date().toISOString();
  const put = db.prepare(
    'INSERT OR REPLACE INTO base_figures (phone, figure, made_at) VALUES (?, ?, ?)',
  );
  for (const f of figures) put.run(phone, Math.round(f), now);
}

/** What the base has worked out for them lately, for the rail to allow. */
export function baseFigures(phone: string, hours = 6): number[] {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  return (
    db
      .prepare('SELECT figure FROM base_figures WHERE phone = ? AND made_at >= ?')
      .all(phone, since) as { figure: number }[]
  ).map((r) => r.figure);
}

/**
 * The buttons last put on this customer's screen, so the words on them can be
 * typed instead of tapped. Kept for two hours, the same as a numbered list:
 * buttons stay visible in a chat long after the message they came with.
 */
export function rememberButtons(
  phone: string,
  buttons: readonly { id: string; title?: string }[],
): void {
  const named = buttons.filter((b) => (b.title ?? '').trim() !== '');
  if (named.length === 0) return;
  const now = new Date().toISOString();
  db.prepare('DELETE FROM shown_buttons WHERE phone = ?').run(phone);
  const put = db.prepare(
    'INSERT OR REPLACE INTO shown_buttons (phone, id, title, shown_at) VALUES (?, ?, ?, ?)',
  );
  for (const b of named) put.run(phone, b.id, (b.title ?? '').slice(0, 60), now);
}

/** What is on their screen now, for reading typed words as a tap. */
export function buttonsShown(phone: string): { id: string; title: string }[] {
  const since = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  return db
    .prepare('SELECT id, title FROM shown_buttons WHERE phone = ? AND shown_at >= ?')
    .all(phone, since) as { id: string; title: string }[];
}

/**
 * What the BASE has already said to this customer, newest first.
 *
 * For the money guard, and safe to trust for a reason worth writing down:
 * every one of these lines passed that guard on its way out, so a figure
 * sitting in here is by construction a figure the base stood behind. An
 * invented one never reached the log - it was stopped before sending.
 */
export function recentBaseWords(phone: string, limit = 12): string[] {
  return (
    db
      .prepare(
        `SELECT body FROM message_log
          WHERE phone = ? AND direction = 'out'
          ORDER BY id DESC LIMIT ?`,
      )
      .all(phone, limit) as { body: string }[]
  ).map((r) => r.body);
}

/** Records that the kitchen was handed the real ticket, not just a nudge. */
export function markOutletNotified(orderNo: string): void {
  db.prepare(`UPDATE orders SET outlet_notified_at = ? WHERE order_no = ?`).run(nowIso(), orderNo);
}

/**
 * Orders this kitchen was never actually given.
 *
 * Only live ones: an order already cancelled, delivered, or long since cooked
 * is not something to hand over now. Oldest first, so a kitchen that reopens
 * the window gets them in the order they were placed.
 */
export function ordersAwaitingTicket(outletId: number): OrderRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM orders
        WHERE outlet_id = ? AND outlet_notified_at = '' AND status = 'pending'
        ORDER BY id ASC`,
    )
    .all(outletId) as unknown as Parameters<typeof hydrateOrder>[0][];
  return rows.map(hydrateOrder);
}

/* ------------------------------------------------------------ unmet demand */

/**
 * Reduces a search phrase to a grouping key.
 *
 * People type "Channa", "channa?", "CHANNA 1kg". Those are one request, and a
 * report that lists them as three tells you nothing. Quantities and units go
 * because "2 lbs channa" and "channa" are the same want.
 */
const UNITS = /\b(\d+(\.\d+)?)?\s*(kg|kgs|g|gram[s]?|lb[s]?|pound[s]?|ml|l|litre[s]?|liter[s]?|pack[s]?|tin[s]?|bottle[s]?|box(es)?|dozen|each)\b/g;

export function normalizeQuery(query: string): string {
  return query
    .toLowerCase()
    .replace(UNITS, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Records a search that found nothing.
 *
 * Silently ignores anything too short or too long to be a real product request,
 * so the report stays readable — a stray "?" or a pasted paragraph is noise, not
 * demand.
 */
export function logSearchMiss(phone: string, query: string): void {
  const normalized = normalizeQuery(query);
  if (normalized.length < 2 || normalized.length > 60) return;

  db.prepare(
    `INSERT INTO search_misses (phone, query, normalized, created_at) VALUES (?, ?, ?, ?)`,
  ).run(phone, query.slice(0, 200), normalized, nowIso());
}

export type SearchMiss = {
  normalized: string;
  /** The most recent raw phrasing, for reading back in the shop's own words. */
  example: string;
  /** How many times it was asked for. */
  times: number;
  /** How many different people asked. The number that decides whether to stock it. */
  people: number;
  lastAskedAt: string;
};

/**
 * What customers asked for and did not find, most-wanted first.
 *
 * Ordered by distinct people rather than raw count on purpose. Twelve people
 * asking for one thing is a gap in the catalogue; one person asking twelve times
 * is a gap in the search. Ranking by people separates the two at a glance.
 */
export function topSearchMisses(days = 30, limit = 20): SearchMiss[] {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = db
    .prepare(
      `SELECT normalized,
              COUNT(*)              AS times,
              COUNT(DISTINCT phone) AS people,
              MAX(created_at)       AS last_asked_at,
              (SELECT query FROM search_misses inner_m
                WHERE inner_m.normalized = m.normalized
                ORDER BY inner_m.id DESC LIMIT 1) AS example
         FROM search_misses m
        WHERE created_at >= ?
        GROUP BY normalized
        ORDER BY people DESC, times DESC, last_asked_at DESC
        LIMIT ?`,
    )
    .all(since, limit) as unknown as {
    normalized: string;
    times: number;
    people: number;
    last_asked_at: string;
    example: string;
  }[];

  return rows.map((r) => ({
    normalized: r.normalized,
    example: r.example ?? r.normalized,
    times: r.times,
    people: r.people,
    lastAskedAt: r.last_asked_at,
  }));
}

export function searchMissCount(days = 30): number {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM search_misses WHERE created_at >= ?`)
    .get(since) as { n: number } | undefined;
  return row?.n ?? 0;
}

/* -------------------------------------------------- the menu came back */

/**
 * How a discarded message is grouped, and deliberately gently.
 *
 * `normalizeQuery` above strips everything that is not a letter or a digit,
 * which is right for a product and wrong here: the two messages that prompted
 * this counter were "9" and a bare thumbs-up, and that normaliser turns the
 * second into an empty string. So this only lowercases, collapses runs of
 * space and drops trailing punctuation — "Hello!" and "hello" are one line,
 * "9" stays "9", and the emoji stays itself.
 */
export function tidySaid(said: string): string {
  return String(said ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?,;:]+$/, '')
    .trim();
}

/**
 * Records a message that got the service menu back instead of an answer.
 *
 * NO FLOOR ON THE LENGTH, which is the one way this differs from
 * `logSearchMiss`. That function ignores anything under two characters
 * because a stray "?" is not demand — here a stray "?" is exactly the
 * reading wanted, since it is somebody who does not know what to type. A
 * ceiling stays, because a pasted paragraph would make the report
 * unreadable, and the raw text is capped the same way the search misses are.
 */
export function logMenuMiss(phone: string, said: string): void {
  const raw = String(said ?? '').trim();
  if (raw === '') return;
  const tidied = tidySaid(raw);
  if (tidied.length > 60) return;

  db.prepare(
    `INSERT INTO menu_misses (phone, said, tidied, created_at) VALUES (?, ?, ?, ?)`,
  ).run(phone, raw.slice(0, 200), tidied, nowIso());
}

/** A question `data/knowledge.md` has no answer to, in the customer's words. */
export function logUnansweredQuestion(phone: string, said: string): void {
  const raw = String(said ?? '').trim().slice(0, 200);
  if (raw === '') return;
  db.prepare(
    `INSERT INTO unanswered_questions (phone, said, tidied, created_at) VALUES (?, ?, ?, ?)`,
  ).run(phone, raw, tidySaid(raw), nowIso());
}

/** What was asked and not written down, by how many different people asked. */
export function unansweredQuestions(
  days = 30,
  limit = 20,
): { example: string; times: number; people: number }[] {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  return db
    .prepare(
      `SELECT MAX(said) AS example, COUNT(*) AS times, COUNT(DISTINCT phone) AS people
         FROM unanswered_questions
        WHERE created_at >= ?
        GROUP BY tidied
        ORDER BY people DESC, times DESC, MAX(id) DESC
        LIMIT ?`,
    )
    .all(since, limit) as { example: string; times: number; people: number }[];
}

export function unansweredCount(days = 30): number {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM unanswered_questions WHERE created_at >= ?`)
    .get(since) as { n: number };
  return row.n;
}

/** A figure the agent quoted that the base never produced. */
export function logStoppedFigure(phone: string, figure: number, said: string): void {
  db.prepare(
    `INSERT INTO stopped_figures (phone, figure, said, created_at) VALUES (?, ?, ?, ?)`,
  ).run(phone, figure, String(said ?? '').slice(0, 500), nowIso());
}

/** A sentence the agent tried to send that carried a word the shop will not. */
export function logStoppedWords(phone: string, said: string): void {
  db.prepare(
    `INSERT INTO stopped_words (phone, said, created_at) VALUES (?, ?, ?)`,
  ).run(phone, String(said ?? '').slice(0, 500), nowIso());
}

export function stoppedWordCount(): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM stopped_words`).get() as { n: number };
  return row.n;
}

/** How many were stopped, and the last few, for the staff report. */
export function stoppedFigures(limit = 5): { phone: string; figure: number; said: string; at: string }[] {
  return db
    .prepare(
      `SELECT phone, figure, said, created_at AS at FROM stopped_figures
       ORDER BY id DESC LIMIT ?`,
    )
    .all(limit) as { phone: string; figure: number; said: string; at: string }[];
}

export function stoppedFigureCount(): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM stopped_figures`).get() as { n: number };
  return row.n;
}

export type MenuMiss = {
  tidied: string;
  /** The most recent raw phrasing, for reading it back as it was sent. */
  example: string;
  /** How many times it arrived. */
  times: number;
  /** How many different people sent it. */
  people: number;
  lastSaidAt: string;
};

/**
 * What the menu was sent back to, most-common first.
 *
 * Ranked by distinct people for the same reason the demand report is: one
 * person sending the same thing six times is one person going round in a
 * circle, and six people sending it once each is a question the opening
 * screen is failing to answer.
 */
export function topMenuMisses(days = 30, limit = 20): MenuMiss[] {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = db
    .prepare(
      `SELECT tidied,
              COUNT(*)              AS times,
              COUNT(DISTINCT phone) AS people,
              MAX(created_at)       AS last_said_at,
              (SELECT said FROM menu_misses inner_m
                WHERE inner_m.tidied = m.tidied
                ORDER BY inner_m.id DESC LIMIT 1) AS example
         FROM menu_misses m
        WHERE created_at >= ?
        GROUP BY tidied
        ORDER BY people DESC, times DESC, last_said_at DESC
        LIMIT ?`,
    )
    .all(since, limit) as unknown as {
    tidied: string;
    times: number;
    people: number;
    last_said_at: string;
    example: string;
  }[];

  return rows.map((r) => ({
    tidied: r.tidied,
    example: r.example ?? r.tidied,
    times: r.times,
    people: r.people,
    lastSaidAt: r.last_said_at,
  }));
}

export function menuMissCount(days = 30): number {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM menu_misses WHERE created_at >= ?`)
    .get(since) as { n: number } | undefined;
  return row?.n ?? 0;
}

/** How many different people have been sent round the loop. For `/health`. */
export function menuMissPeople(days = 30): number {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const row = db
    .prepare(`SELECT COUNT(DISTINCT phone) AS n FROM menu_misses WHERE created_at >= ?`)
    .get(since) as { n: number } | undefined;
  return row?.n ?? 0;
}

/* ------------------------------------------------------------ order status */

/** The lifecycle a staff member can move an order through. */
export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  // Food is cooked and waiting on the counter. Only restaurant orders reach it,
  // and it is the moment a delivery associate is sent — any earlier and the delivery associate stands in
  // the shop watching a fryer.
  'ready',
  'on_the_way',
  'delivered',
  'cancelled',
  // A parcel carried to its destination and brought back: nobody there, or a
  // code that would not verify.
  //
  // Not a cancellation, and the difference is money. A cancelled job never
  // happened; a returned one was accepted, collected, paid for and driven
  // across town. Filed as cancelled it would vanish from the day's takings
  // while the associate was still holding the cash.
  'returned',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type OrderRecord = {
  orderNo: string;
  phone: string;
  customerName: string;
  address: string;
  contactPhone: string;
  deliveryNote: string;
  /**
   * The two notes in English, where the customer wrote them in something
   * else. Empty when there is nothing to add - either they wrote in English
   * or the translation did not happen - so a card can tell "here is the
   * English" from "there is no English", and never prints one line twice.
   */
  deliveryNoteEn: string;
  /** For the people making the food: "no onion", "allergic to peanuts". */
  kitchenNote: string;
  kitchenNoteEn: string;
  /** What the goods came to, before delivery. */
  subtotal: number;
  /** What was charged to bring them. `total` is the two added up. */
  deliveryFee: number;
  /** The zone it was charged under, by name, or '' if it was a flat fee. */
  deliveryZone: string;
  /**
   * When the customer asked for it, ISO, or '' for as soon as it is ready.
   */
  deliverAt: string;
  /** Their own words about the time — "before 6", "after work". */
  deliverNote: string;
  total: number;
  /** Points spent on this order, and what they took off it. 0 for most. */
  rewardPoints: number;
  rewardValue: number;
  /** A taxi's waiting, totalled across the trip, and the stop still open. */
  waitedMinutes: number;
  waitingSince: string;
  /** What the shop quoted for a taxi. 0 where no fare was set. */
  quotedFare: number;
  /** When the car reached the pickup. '' until the driver says so. */
  arrivedAt: string;
  /** How it was agreed to be paid, e.g. `cash_on_delivery`. */
  paymentMethod: string;
  status: OrderStatus;
  placedAt: string;
  /**
   * Where this order goes. Null only on orders placed before pins existed —
   * every new order has one, because checkout will not complete without it.
   */
  location: SavedPin | null;
  /**
   * The kitchen this was cooked in, or null for a grocery order picked from the
   * shop's own shelves. Present on the order rather than looked up, so a change
   * of premises cannot move a collection that already happened.
   */
  outlet: {
    id: number;
    name: string;
    pickupAddress: string;
    pickupLat: number | null;
    pickupLng: number | null;
    prepMinutes: number;
  } | null;
  /**
   * Where the delivery associate collects, whoever it belongs to — a restaurant for food, a
   * sender's door for a parcel. Read from the order's own columns rather than
   * through the outlet, so a parcel (which has no outlet) still has a pickup.
   */
  pickup: { address: string; latitude: number | null; longitude: number | null } | null;
  /**
   * When the kitchen handed the food over, or empty. Separate from the status
   * on purpose: a kitchen knows when food left its counter, but only the
   * associate knows they are carrying it.
   */
  handedOverAt: string;
  /** When the food was marked ready, and when an associate took it. */
  readyAt: string;
  upliftedAt: string;
  /** Who carried it, as they were when they took it. Empty until uplifted. */
  driverName: string;
  driverVehicle: string;
  /** The delivery associate this was dispatched to, empty until the food is ready. */
  driverPhone: string;
  /** 'grocery' | 'restaurant' | 'parcel'. A parcel carries no items. */
  kind: string;
  /**
   * Who receives a parcel, which is not the customer who sent it. Empty on a
   * shopping order, where the customer is also the recipient.
   */
  recipientName: string;
  recipientPhone: string;
  /** What is being sent, in the sender's words. */
  parcelDetails: string;
  /**
   * Whether the pin belongs to the recipient rather than to the buyer.
   *
   * Only meaningful when `recipientName` is set. False means the pin on this
   * order is the buyer's own saved one, which is not where this delivery goes.
   */
  recipientPin: boolean;
  /** Why it was cancelled, empty unless it was. */
  cancelReason: string;
  /** Who cancelled it: 'outlet', 'staff', 'customer', or empty. */
  cancelledBy: string;
  items: { name: string; qty: number; unit: string; options: string; lineTotal: number }[];
};

function hydrateOrder(row: {
  id: number;
  order_no: string;
  phone: string;
  customer_name: string;
  address: string;
  contact_phone: string;
  delivery_note: string;
  latitude: number | null;
  longitude: number | null;
  location_label: string | null;
  outlet_id: number | null;
  outlet_name: string | null;
  pickup_address: string | null;
  pickup_lat: number | null;
  pickup_lng: number | null;
  prep_minutes: number | null;
  driver_phone: string | null;
  handed_over_at: string | null;
  driver_name: string | null;
  driver_vehicle: string | null;
  ready_at: string | null;
  uplifted_at: string | null;
  kind: string | null;
  /** Written on every status change; empty on rows that predate the column. */
  updated_at: string | null;
  recipient_name: string | null;
  recipient_phone: string | null;
  parcel_details: string | null;
  recipient_pin: number | null;
  cancel_reason: string | null;
  cancelled_by: string | null;
  // Both halves of the total, not just the sum. They have been in the table
  // since the first order was written and were simply never read back: until
  // the receipt there was nothing customer-facing that had to say what the
  // money was made of. Null-guarded for rows written before the columns.
  subtotal: number | null;
  delivery_fee: number | null;
  delivery_zone: string | null;
  deliver_at: string | null;
  deliver_note: string | null;
  payment_method: string | null;
  total: number;
  reward_points: number | null;
  reward_value: number | null;
  waited_minutes: number | null;
  waiting_since: string | null;
  quoted_fare: number | null;
  arrived_at: string | null;
  status: string;
  created_at: string;
}): OrderRecord {
  const pin = pinFromRow(row);
  return {
    orderNo: row.order_no,
    phone: row.phone,
    customerName: row.customer_name,
    address: row.address,
    contactPhone: row.contact_phone || row.phone,
    deliveryNote: row.delivery_note,
    deliveryNoteEn: (row as { delivery_note_en?: string }).delivery_note_en ?? '',
    kitchenNote: (row as { kitchen_note?: string }).kitchen_note ?? '',
    kitchenNoteEn: (row as { kitchen_note_en?: string }).kitchen_note_en ?? '',
    deliveryZone: row.delivery_zone ?? '',
    deliverAt: row.deliver_at ?? '',
    deliverNote: row.deliver_note ?? '',
    total: row.total,
    rewardPoints: row.reward_points ?? 0,
    rewardValue: row.reward_value ?? 0,
    waitedMinutes: row.waited_minutes ?? 0,
    waitingSince: row.waiting_since ?? '',
    quotedFare: row.quoted_fare ?? 0,
    arrivedAt: row.arrived_at ?? '',
    status: row.status as OrderStatus,
    placedAt: row.created_at,
    // An order's pin was fixed at checkout; `pinnedAt` on an order means the
    // moment it was placed, not when the customer first shared the location.
    location: pin ? { ...pin, pinnedAt: row.created_at } : null,
    outlet:
      row.outlet_id === null || row.outlet_id === undefined
        ? null
        : {
            id: row.outlet_id,
            name: row.outlet_name ?? '',
            pickupAddress: row.pickup_address ?? '',
            pickupLat: row.pickup_lat ?? null,
            pickupLng: row.pickup_lng ?? null,
            prepMinutes: row.prep_minutes ?? 0,
          },
    pickup:
      row.pickup_lat !== null && row.pickup_lng !== null
        ? {
            address: row.pickup_address ?? '',
            latitude: row.pickup_lat,
            longitude: row.pickup_lng,
          }
        : row.pickup_address
          ? { address: row.pickup_address, latitude: null, longitude: null }
          : null,
    handedOverAt: row.handed_over_at ?? '',
    readyAt: row.ready_at ?? '',
    upliftedAt: row.uplifted_at ?? '',
    driverPhone: row.driver_phone ?? '',
    driverName: row.driver_name ?? '',
    driverVehicle: row.driver_vehicle ?? '',
    kind: row.kind ?? 'grocery',
    recipientName: row.recipient_name ?? '',
    recipientPhone: row.recipient_phone ?? '',
    parcelDetails: row.parcel_details ?? '',
    recipientPin: Boolean(row.recipient_pin),
    cancelReason: row.cancel_reason ?? '',
    cancelledBy: row.cancelled_by ?? '',
    subtotal: row.subtotal ?? 0,
    deliveryFee: row.delivery_fee ?? 0,
    paymentMethod: row.payment_method ?? '',
    items: (
      db
        .prepare(
          `SELECT name, qty, unit, options, line_total FROM order_items WHERE order_id = ?`,
        )
        .all(row.id) as unknown as {
        name: string; qty: number; unit: string; options: string; line_total: number;
      }[]
    ).map((i) => ({
      name: i.name, qty: i.qty, unit: i.unit, options: i.options ?? '', lineTotal: i.line_total,
    })),
  };
}

/**
 * The lines of a past order, as the shop would need to buy them again.
 *
 * Carries the SKU and what each line cost at the time, which the hydrated
 * order deliberately does not: a receipt is about what happened, and this is
 * about doing it again. The old price is what lets a customer be told their
 * usual has gone up, rather than finding out at the door.
 */
export function orderLines(
  orderNo: string,
): { sku: string; name: string; qty: number; options: string; wasUnitPrice: number }[] {
  const row = db.prepare(`SELECT id FROM orders WHERE order_no = ?`).get(orderNo) as
    | { id: number }
    | undefined;
  if (!row) return [];
  return db
    .prepare(
      `SELECT sku, name, qty, options, unit_price AS wasUnitPrice
         FROM order_items WHERE order_id = ? ORDER BY id ASC`,
    )
    .all(row.id) as unknown as {
    sku: string;
    name: string;
    qty: number;
    options: string;
    wasUnitPrice: number;
  }[];
}

/**
 * The order a customer most likely means by "the same as last time".
 *
 * The newest one that actually had items in it and was not cancelled -
 * cancelled is the one order nobody means by "the usual", and a parcel has
 * nothing to put in a basket.
 */
export function lastRepeatableOrder(phone: string): string {
  const row = db
    .prepare(
      `SELECT o.order_no AS orderNo
         FROM orders o
        WHERE o.phone = ? AND o.status <> 'cancelled' AND o.kind <> 'parcel'
          AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)
        ORDER BY o.id DESC LIMIT 1`,
    )
    .get(phone) as { orderNo: string } | undefined;
  return row?.orderNo ?? '';
}

/**
 * Accepts "TXI-00007", "ord-7" or plain "7".
 *
 * Matched on the digits alone, and the prefix in what was typed is ignored
 * entirely. A dispatcher reading a card aloud will not type the padding, an
 * associate answering a button sends the bare number, and somebody who types
 * ORD for a taxi has still told us which job they mean - there is only one 7.
 */
export function findOrder(reference: string): OrderRecord | null {
  const n = orderDigits(reference);
  if (!n) return null;

  const row = db.prepare(`SELECT * FROM orders WHERE ${ORDER_N} = ?`).get(n) as
    | Parameters<typeof hydrateOrder>[0]
    | undefined;
  return row ? hydrateOrder(row) : null;
}

/**
 * One order, but only if it belongs to this phone.
 *
 * Order numbers are sequential and are read out to customers, so guessing a
 * neighbour's is trivial. Everything a customer-facing tool looks up must be
 * scoped to the number they are messaging from — this is that scope, kept in one
 * place so no caller can forget it.
 */
export function customerOrder(phone: string, reference: string): OrderRecord | null {
  const order = findOrder(reference);
  return order && order.phone === phone ? order : null;
}

/* ------------------------------------------------- proof of delivery code */

/**
 * How many wrong guesses before a code is spent.
 *
 * Five. Four digits is 9,000 possibilities, so this is nowhere near a number
 * somebody could guess their way through — it is there to stop an associate
 * verifying a delivery without the customer, which three did just as well.
 *
 * Three was too tight at a real door. A customer reading digits off a phone in
 * the dark, a neighbour taking the bag, an older message read out by mistake:
 * each of those costs a try, and running out closes the order unverified for
 * a delivery that was perfectly honest.
 */
export const CODE_ATTEMPT_LIMIT = 5;

export type DeliveryCodeState = {
  /** Whether this order has a code at all. Old rows do not. */
  exists: boolean;
  /** Whether the digits actually reached the customer. */
  sent: boolean;
  /** When it was read back correctly, or empty. */
  verifiedAt: string;
  /** Wrong guesses so far. */
  attempts: number;
  /** Spent: too many wrong guesses, so it can no longer be verified. */
  burnt: boolean;
};

function codeRow(orderNo: string): {
  code: string;
  sentAt: string;
  verifiedAt: string;
  attempts: number;
} | null {
  const row = db
    .prepare(
      `SELECT delivery_code AS code, code_sent_at AS sentAt,
              code_verified_at AS verifiedAt, code_attempts AS attempts
         FROM orders WHERE order_no = ?`,
    )
    .get(orderNo) as
    | { code: string; sentAt: string; verifiedAt: string; attempts: number }
    | undefined;
  return row ?? null;
}

/**
 * What the associate's side needs to know, and nothing more.
 *
 * Deliberately returns no digits. The code is not on `OrderRecord` either, and
 * that is the whole safeguard: every operator message - the job card, `jobs`,
 * the dispatch alert, the CSV - is built from an `OrderRecord`, so there is no
 * code on the object for a future edit to print by accident. A code the person
 * at the door can read off their own screen proves nothing.
 */
export function deliveryCodeState(orderNo: string): DeliveryCodeState {
  const row = codeRow(orderNo);
  if (!row || !row.code) {
    return { exists: false, sent: false, verifiedAt: '', attempts: 0, burnt: false };
  }
  return {
    exists: true,
    sent: Boolean(row.sentAt),
    verifiedAt: row.verifiedAt || '',
    attempts: row.attempts,
    burnt: row.attempts >= CODE_ATTEMPT_LIMIT,
  };
}

/**
 * The digits themselves, for the customer's own message and nowhere else.
 *
 * TWO callers, and both are the customer's own side of the exchange: the
 * on-its-way notification, and the block a restaurant forwards to a customer
 * who has never written to the base. A third wants reading very carefully,
 * and THE DIRECTION is the thing to read. The customer holds these digits and
 * READS THEM OUT at the door; the associate types what they hear, and typing
 * it is the delivery. An operator message carrying them would prove nothing,
 * which is why no card, queue, alert or export has them and why they are not
 * on `OrderRecord` at all.
 *
 * This warning used to say "one caller", and the second caller was added
 * without reading it - which is how the forwarded block came to tell a
 * customer that the person bringing the food would say the code.
 */
export function deliveryCodeFor(orderNo: string): string {
  return codeRow(orderNo)?.code ?? '';
}

/**
 * One order, found by the four digits the customer is holding, and only when
 * those digits arrive FROM the number the order is going to.
 *
 * A way IN, which is not the same thing as a way to verify, and the two must
 * never be confused. `verifyDeliveryCode` below is the ASSOCIATE typing what
 * the customer read out at the door, and typing it IS the delivery. This is
 * the customer themselves writing in. Nothing is delivered by it, no attempt
 * is counted, and no code is spent.
 *
 * WHY IT IS NOT A LEAK, which is the only question worth asking here. Four
 * digits are guessable, and this file says so plainly: a wrong attempt tells
 * an associate nothing about somebody else's order, because an order number
 * is four digits and sequential and anybody could type one. So the digits are
 * NOT the proof. The NUMBER is. This answers only when the code belongs to an
 * order already addressed to the phone it came from, which is exactly the
 * scope `customerOrder` keeps for an order number.
 *
 * ON `contact_phone` RATHER THAN `phone`, and that is the whole use of it. A
 * restaurant's phoned-in order is booked by the KITCHEN, so the order's
 * `phone` is the kitchen's and the customer has never written to the base at
 * all. The same is true of every order a buyer places for somebody else.
 * Those recipients are precisely the people with no way in: WhatsApp refuses
 * a business-initiated message to a number that has never written in, so
 * until they write first the base cannot reach them, and the only thing they
 * hold is four digits somebody passed on.
 *
 * Newest first, because a number that has ordered twice in a day holds two
 * codes and the live one is the one they are asking about.
 */
export function orderByDoorCode(phone: string, typed: string): OrderRecord | null {
  if (!config.deliveryCode) return null;

  const digits = String(typed ?? '').replace(/[^0-9]/g, '');
  const mine = String(phone ?? '').replace(/[^0-9]/g, '');
  if (digits.length !== 4 || !mine) return null;

  const rows = db
    .prepare(`SELECT * FROM orders WHERE delivery_code = ? ORDER BY id DESC`)
    .all(digits) as Parameters<typeof hydrateOrder>[0][];

  for (const row of rows) {
    const order = hydrateOrder(row);
    // Settled orders are nobody's way in. A delivered or cancelled order has
    // nothing left to say and its digits should stop opening anything.
    if (order.status === 'delivered' || order.status === 'cancelled' || order.status === 'returned') {
      continue;
    }
    const to = [order.contactPhone, order.recipientPhone, order.phone]
      .map((n) => String(n ?? '').replace(/[^0-9]/g, ''))
      .filter(Boolean);
    if (to.includes(mine)) return order;
  }
  return null;
}

/**
 * A taxi's safety code, for the two messages that carry it and nowhere else.
 *
 * The opposite of `deliveryCodeFor` in who may read it: these digits go on the
 * DRIVER's card, because the driver is the one who says them. The passenger
 * holds the same four digits in their own chat and checks them against what
 * the driver says before getting into the car.
 *
 * Guarded on the kind rather than trusted to the caller. If this is ever
 * pointed at a delivery it returns nothing, so a future edit cannot use it to
 * print a customer's door code onto an associate's card — which is the one
 * thing the delivery code exists to prevent.
 */
export function safetyCodeFor(orderNo: string): string {
  const row = db
    .prepare(`SELECT kind, safety_code AS code FROM orders WHERE order_no = ?`)
    .get(orderNo) as { kind: string; code: string } | undefined;
  if (!row || row.kind !== 'taxi') return '';
  return row.code ?? '';
}

/**
 * Records that the code reached the customer.
 *
 * Called only after the message has actually gone, and only when it went as
 * free text. The template route cannot carry the digits, so an order dispatched
 * outside the 24-hour window has a code that nobody has seen - and the
 * associate must not then be asked for it, or every such order reads as a
 * failed verification by somebody who did nothing wrong.
 */
export function markCodeSent(orderNo: string): void {
  db.prepare(`UPDATE orders SET code_sent_at = ? WHERE order_no = ? AND code_sent_at = ''`).run(
    nowIso(),
    orderNo,
  );
}

export type CodeCheck = 'verified' | 'already' | 'wrong' | 'spent' | 'none';

/**
 * Checks what the associate typed against what the customer holds.
 *
 * Write-once, like the other delivery stamps: a code verified at 18:42 was
 * verified at 18:42, and re-reading it later must not move that. A wrong guess
 * is counted whether or not it was honest, because the count is the only thing
 * standing between nine thousand possibilities and a free verification.
 */
export function verifyDeliveryCode(orderNo: string, typed: string): CodeCheck {
  const row = codeRow(orderNo);
  if (!row || !row.code) return 'none';
  if (row.verifiedAt) return 'already';
  if (row.attempts >= CODE_ATTEMPT_LIMIT) return 'spent';

  const digits = typed.replace(/[^0-9]/g, '');
  if (digits === row.code) {
    db.prepare(
      `UPDATE orders SET code_verified_at = ? WHERE order_no = ? AND code_verified_at = ''`,
    ).run(nowIso(), orderNo);
    return 'verified';
  }

  db.prepare(`UPDATE orders SET code_attempts = code_attempts + 1 WHERE order_no = ?`).run(orderNo);
  // 'spent' when that was the last one, so the caller can say so in the same
  // breath rather than inviting a fourth guess it would then refuse.
  return (codeRow(orderNo)?.attempts ?? 0) >= CODE_ATTEMPT_LIMIT ? 'spent' : 'wrong';
}

/**
 * Whether this order's code was read back at the door.
 *
 * The other half of `deliveryCodeUnconfirmed`, and not its negation: an order
 * that never had a code is neither confirmed nor unconfirmed, and must be told
 * neither thing.
 */
export function deliveryCodeConfirmed(orderNo: string): boolean {
  if (!config.deliveryCode) return false;
  const st = deliveryCodeState(orderNo);
  return st.exists && Boolean(st.verifiedAt);
}

/**
 * Whether a code reached this customer and was never read back.
 *
 * Not the same question as `deliveryCodeExpected`, and the difference is the
 * whole point. By the time such an order is delivered its code has been spent,
 * so "expected" is already false - what remains true, permanently, is that
 * digits were issued and never confirmed. That is what the customer is told
 * and what the export records.
 *
 * False when no code was ever issued: an old order, or one dispatched outside
 * WhatsApp's 24-hour window where the fixed template could not carry digits.
 * Those customers had nothing to confirm, and telling them a code went
 * unconfirmed would be nonsense.
 */
export function deliveryCodeUnconfirmed(orderNo: string): boolean {
  if (!config.deliveryCode) return false;
  const st = deliveryCodeState(orderNo);
  return st.exists && st.sent && !st.verifiedAt;
}

/**
 * Whether this order is waiting on a code right now.
 *
 * The one predicate, in one place. Three callers need it - the card that tells
 * an associate what to do, the gate that will not close an order without it,
 * and the parser that reads four bare digits as an answer - and three copies of
 * it would eventually disagree about which orders are exempt.
 */
export function deliveryCodeExpected(orderNo: string): boolean {
  if (!config.deliveryCode) return false;
  const st = deliveryCodeState(orderNo);
  return st.exists && st.sent && !st.verifiedAt && !st.burnt;
}

/**
 * Gives up on a code: the associate is at the door and the customer has none.
 *
 * Spends it rather than deleting it. The order can then be delivered, and the
 * record keeps the shape that matters - a code was issued, it reached the
 * customer, and it was never read back - which is exactly what an unverified
 * delivery is. Deleting the code would make the order look like one that never
 * had one, and those are nobody's fault.
 */
export function giveUpOnCode(orderNo: string): void {
  db.prepare(`UPDATE orders SET code_attempts = ? WHERE order_no = ? AND code_verified_at = ''`).run(
    CODE_ATTEMPT_LIMIT,
    orderNo,
  );
}

/** How many guesses are left, for the message that tells them. */
export function codeAttemptsLeft(orderNo: string): number {
  const row = codeRow(orderNo);
  return Math.max(0, CODE_ATTEMPT_LIMIT - (row?.attempts ?? 0));
}

/**
 * Every order ever placed, oldest first, with the money broken out.
 *
 * For the backup, and nothing else. `OrderRecord` deliberately omits the
 * subtotal, the delivery fee and the payment method because no message ever
 * needs them — but a record you are keeping in case the disk dies has to hold
 * the whole transaction, not the parts that happened to be worth saying out
 * loud. Oldest first so an export read top to bottom is the order of trading.
 */
export type ArchivedOrder = OrderRecord & {
  subtotal: number;
  deliveryFee: number;
  paymentMethod: string;
  /** When the status last moved. Falls back to the placing time on old rows. */
  statusChangedAt: string;
  /**
   * Proof of delivery, as two facts rather than one flag.
   *
   * Whether the code reached the customer, and whether it was read back. The
   * digits themselves are deliberately absent: the export is the file that
   * gets emailed around, and codes for orders still in flight have no business
   * travelling with it.
   */
  codeSentAt: string;
  codeVerifiedAt: string;
  /** Who took it from the pickup, when that is not who finished the job. */
  upliftedBy: string;
  /** Why a parcel came back: 'nobody_there', 'wrong_code', or empty. */
  returnReason: string;
};

export function allOrders(): ArchivedOrder[] {
  const rows = db.prepare(`SELECT * FROM orders ORDER BY id ASC`).all() as unknown as (
    Parameters<typeof hydrateOrder>[0] & {
      subtotal: number;
      delivery_fee: number;
      payment_method: string;
      code_sent_at: string | null;
      code_verified_at: string | null;
      return_reason: string | null;
      uplifted_by: string | null;
    }
  )[];

  return rows.map((row) => ({
    ...hydrateOrder(row),
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    paymentMethod: row.payment_method ?? '',
    statusChangedAt: row.updated_at || row.created_at,
    codeSentAt: row.code_sent_at ?? '',
    codeVerifiedAt: row.code_verified_at ?? '',
    upliftedBy: row.uplifted_by ?? '',
    returnReason: row.return_reason ?? '',
  }));
}

/**
 * A parcel job.
 *
 * Written straight to the orders table rather than a table of its own, so it
 * inherits the whole machinery an order already has: a number, a status
 * lifecycle, staff commands, delivery associate dispatch and customer notifications. The
 * fields line up: pickup_* is where the delivery associate collects — a restaurant for food,
 * the sender's door for a parcel — and the delivery pin is where it goes.
 *
 * It carries no products, so anything reading order_items must cope with an
 * order that has none.
 */
export function createParcelJob(args: {
  phone: string;
  senderName: string;
  /**
   * Either end may be a pin, an address in words, or both.
   *
   * A pin is better - it is unambiguous and it is what a maps app opens - but
   * plenty of people booking a parcel are nowhere near either end of it, and
   * cannot drop a pin on a door they are not standing at. Refusing those
   * bookings loses them; the associate reads the address and rings instead.
   */
  pickup: { latitude: number; longitude: number; label?: string } | null;
  pickupAddress: string;
  destination: { latitude: number; longitude: number; label?: string } | null;
  destinationAddress: string;
  recipientName: string;
  recipientPhone: string;
  contents: string;
  fee: number;
  contactPhone: string;
}): { orderNo: string } {
  db.exec('BEGIN IMMEDIATE');
  try {
    const orderNo = nextOrderNumber('parcel');

    db.prepare(
      `INSERT INTO orders
         (order_no, kind, phone, customer_name, address, contact_phone, delivery_note,
          latitude, longitude, location_label,
          pickup_address, pickup_lat, pickup_lng,
          recipient_name, recipient_phone, parcel_details, delivery_code, recipient_pin,
          subtotal, delivery_fee, total, payment_method, status, created_at)
       VALUES (?, 'parcel', ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'cash_on_delivery', 'pending', ?)`,
    ).run(
      orderNo,
      args.phone,
      args.senderName,
      args.destinationAddress,
      args.contactPhone,
      args.destination?.latitude ?? null,
      args.destination?.longitude ?? null,
      args.destination?.label ?? '',
      args.pickupAddress,
      args.pickup?.latitude ?? null,
      args.pickup?.longitude ?? null,
      args.recipientName,
      args.recipientPhone,
      args.contents,
      // A parcel is the strongest case for a code: the person at the door is
      // not the person who placed the order. The sender gets the digits and
      // passes them to whoever is receiving - which is the only way the shop
      // can show the parcel reached the right hands rather than a doorstep.
      newDeliveryCode(),
      // A parcel's destination pin was shared FOR this destination, which is
      // precisely what this flag means. On a food order it guards against the
      // buyer's own saved pin being mistaken for the recipient's door; here
      // there is no saved pin involved, so without this a properly pinned
      // parcel would have shown NO PIN and no link at all.
      args.destination ? 1 : 0,
      args.fee,
      args.fee,
      nowIso(),
    );
    db.exec('COMMIT');
    recordEvent(orderNo, 'booked', '', `parcel for ${args.recipientName}`);
    return { orderNo };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * A taxi job: a person collected from one place and taken to another.
 *
 * The same two-ended shape as a parcel, and reusing its columns deliberately -
 * pickup at one end, the order's own address at the other, either of them a
 * pin, words, or both. What differs is what is carried, and that changes two
 * things.
 *
 * No delivery code. A parcel has one because the person at the door is not the
 * person who booked it, and the digits are how the shop knows it reached the
 * right hands. A passenger is in the car; asking them to read out a number on
 * arrival is theatre.
 *
 * No fee either. The associate agrees it, as with an unpriced parcel, because
 * this shop does not meter rides and a figure nobody agreed to is an argument
 * on a kerb.
 */
export function createTaxiJob(args: {
  phone: string;
  /** Who is travelling. The booker, unless they say otherwise. */
  passengerName: string;
  passengerPhone: string;
  pickup: { latitude: number; longitude: number; label?: string } | null;
  pickupAddress: string;
  destination: { latitude: number; longitude: number; label?: string } | null;
  destinationAddress: string;
  /** "2 passengers", "with a wheelchair" - whatever they said. */
  note: string;
  /** When they want collecting, ISO, or '' for now. */
  wantedAt: string;
  wantedNote: string;
  /** What the shop quoted, from the tariff. 0 when it could not price it. */
  fare?: number;
}): { orderNo: string } {
  db.exec('BEGIN IMMEDIATE');
  try {
    const orderNo = nextOrderNumber('taxi');
    db.prepare(
      `INSERT INTO orders
         (order_no, kind, phone, customer_name, address, contact_phone, delivery_note,
          latitude, longitude, location_label,
          pickup_address, pickup_lat, pickup_lng,
          recipient_name, recipient_phone, parcel_details, delivery_code, recipient_pin,
          deliver_at, deliver_note, safety_code, quoted_fare,
          subtotal, delivery_fee, total, payment_method, status, created_at)
       VALUES (?, 'taxi', ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, 0, 0, 0, 'cash_on_delivery', 'pending', ?)`,
    ).run(
      orderNo,
      args.phone,
      args.passengerName,
      args.destinationAddress,
      args.passengerPhone,
      args.destination?.latitude ?? null,
      args.destination?.longitude ?? null,
      args.destination?.label ?? '',
      args.pickupAddress,
      args.pickup?.latitude ?? null,
      args.pickup?.longitude ?? null,
      args.passengerName,
      args.passengerPhone,
      args.note,
      // The destination pin was shared FOR this destination, which is what
      // the flag means - without it a properly pinned drop-off would show
      // NO PIN and no link at all.
      args.destination ? 1 : 0,
      args.wantedAt,
      args.wantedNote,
      // Issued at booking, not at acceptance, so the digits exist before
      // anything can be sent that ought to carry them. The same generator as
      // a delivery code and the same unguessable four digits; what differs is
      // who says them to whom.
      newDeliveryCode(),
      Math.max(0, Math.round(args.fare ?? 0)),
      nowIso(),
    );
    db.exec('COMMIT');
    recordEvent(orderNo, 'booked', '', `taxi for ${args.passengerName}`);
    return { orderNo };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/* ----------------------------------------------------------- parked carts */

/**
 * A cart set aside, identified by what it was for.
 *
 * 0 is the grocery cart; any other value is that outlet's id. Not null, because
 * it is part of a primary key and SQLite does not treat nulls as equal.
 */
const GROCERY_KEY = 0;
const cartKey = (outletId: number | null): number => outletId ?? GROCERY_KEY;

export type ParkedCart = {
  /** Null for the grocery cart. */
  outletId: number | null;
  /** The outlet's name, or 'Groceries'. */
  label: string;
  itemCount: number;
  lines: { name: string; qty: number; options: string }[];
  parkedAt: string;
};

/**
 * Moves the live cart aside so another one can be built.
 *
 * Returns what was parked, or null when there was nothing in it. Replaces any
 * cart already parked under the same key: a customer who parks groceries twice
 * means the second lot, not both.
 */
export function parkCart(phone: string): ParkedCart | null {
  const cart = getCart(phone);
  if (cart.lines.length === 0) return null;

  const key = cartKey(cart.outlet?.id ?? null);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`DELETE FROM parked_cart_items WHERE phone = ? AND outlet_key = ?`).run(phone, key);
    const insert = db.prepare(
      `INSERT INTO parked_cart_items (phone, outlet_key, product_id, options, qty, parked_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const line of cart.lines) {
      insert.run(phone, key, line.product.id, line.options, line.qty, nowIso());
    }
    db.prepare(`DELETE FROM cart_items WHERE phone = ?`).run(phone);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    outletId: cart.outlet?.id ?? null,
    label: cart.outlet?.name ?? 'Groceries',
    itemCount: cart.itemCount,
    lines: cart.lines.map((l) => ({
      name: l.product.name,
      qty: l.qty,
      options: l.optionsSummary,
    })),
    parkedAt: nowIso(),
  };
}

export function listParkedCarts(phone: string): ParkedCart[] {
  const rows = db
    .prepare(
      `SELECT p.outlet_key AS outletKey, p.options, p.qty, p.parked_at AS parkedAt,
              pr.name AS name
         FROM parked_cart_items p
         JOIN products pr ON pr.id = p.product_id
        WHERE p.phone = ? ORDER BY p.outlet_key, p.parked_at`,
    )
    .all(phone) as unknown as {
    outletKey: number;
    options: string;
    qty: number;
    parkedAt: string;
    name: string;
  }[];

  const byKey = new Map<number, ParkedCart>();
  for (const row of rows) {
    const outletId = row.outletKey === GROCERY_KEY ? null : row.outletKey;
    let cart = byKey.get(row.outletKey);
    if (!cart) {
      cart = {
        outletId,
        label: outletId === null ? 'Groceries' : (outletById(outletId)?.name ?? 'a restaurant'),
        itemCount: 0,
        lines: [],
        parkedAt: row.parkedAt,
      };
      byKey.set(row.outletKey, cart);
    }
    cart.itemCount += row.qty;
    cart.lines.push({ name: row.name, qty: row.qty, options: summariseStored(row.options) });
  }
  return [...byKey.values()];
}

/**
 * Brings a parked cart back into the live cart.
 *
 * Refuses rather than merging when something is already in the cart — two carts
 * silently becoming one is how an order goes out with somebody's lunch in it.
 */
export function restoreCart(phone: string, outletId: number | null): number {
  if (getCart(phone).lines.length > 0) {
    throw new Error('The cart is not empty. Park or clear it before restoring another.');
  }

  const key = cartKey(outletId);
  const rows = db
    .prepare(`SELECT product_id AS productId, options, qty FROM parked_cart_items WHERE phone = ? AND outlet_key = ?`)
    .all(phone, key) as unknown as { productId: number; options: string; qty: number }[];
  if (rows.length === 0) return 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    const insert = db.prepare(
      `INSERT INTO cart_items (phone, product_id, options, qty, added_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(phone, product_id, options) DO UPDATE SET qty = excluded.qty`,
    );
    let restored = 0;
    for (const row of rows) {
      // A dish withdrawn or sold out while parked is dropped rather than
      // restored, so a customer is never handed back something unbuyable.
      const product = db
        .prepare(`SELECT id FROM products WHERE id = ? AND active = 1 AND sold_out = 0`)
        .get(row.productId) as { id: number } | undefined;
      if (!product) continue;
      insert.run(phone, row.productId, row.options, row.qty, nowIso());
      restored += row.qty;
    }
    db.prepare(`DELETE FROM parked_cart_items WHERE phone = ? AND outlet_key = ?`).run(phone, key);
    if (restored > 0) claimWaitingDetails(phone);
    db.exec('COMMIT');
    return restored;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function discardParkedCart(phone: string, outletId: number | null): void {
  // Unless the open basket is from the same shop, and they are its details too.
  if (!cartTouchedAt(phone) || cartOutletId(phone) !== outletId) {
    forgetBasketDetails(phone, cartKey(outletId));
  }
  db.prepare(`DELETE FROM parked_cart_items WHERE phone = ? AND outlet_key = ?`).run(
    phone,
    cartKey(outletId),
  );
}

/* ------------------------------------------------------------ menu drafts */

export type MenuDraftRow = { code: string; payload: string; pages: number };

export function getMenuDraft(phone: string): MenuDraftRow | null {
  const row = db
    .prepare(`SELECT code, payload, pages FROM menu_drafts WHERE phone = ?`)
    .get(phone) as MenuDraftRow | undefined;
  return row ?? null;
}

export function saveMenuDraft(phone: string, code: string, payload: string, pages: number): void {
  db.prepare(
    `INSERT INTO menu_drafts (phone, code, payload, pages, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET
       code = excluded.code, payload = excluded.payload,
       pages = excluded.pages, updated_at = excluded.updated_at`,
  ).run(phone, code, payload, pages, nowIso());
}

export function clearMenuDraft(phone: string): void {
  db.prepare(`DELETE FROM menu_drafts WHERE phone = ?`).run(phone);
}

/** Every menu item an outlet currently has, for replacing a published menu. */
export function outletMenu(outletId: number): Product[] {
  return db
    .prepare(`SELECT *, ${PRODUCT_COLUMNS} FROM products WHERE outlet_id = ?`)
    .all(outletId) as unknown as Product[];
}

export function deactivateOutletMenu(outletId: number): number {
  const info = db
    .prepare(`UPDATE products SET active = 0, updated_at = ? WHERE outlet_id = ? AND active = 1`)
    .run(nowIso(), outletId);
  invalidateSearchIndex();
  return Number(info.changes);
}

/* ---------------------------------------------------------- parcel drafts */

/** One end of a parcel: who, where, and the number to ring. */
export type ParcelParty = { name: string; address: string; phone: string };

export type ParcelDraft = {
  pickup: { latitude: number; longitude: number; label: string } | null;
  destination: { latitude: number; longitude: number; label: string } | null;
  /**
   * The two parties, as far as they have been agreed.
   *
   * Written down a half at a time, each only once the customer has had it read
   * back and said yes. Six facts arrive across several messages and a parcel
   * sent to the wrong half of them is a journey nobody can undo, so the
   * conversation is allowed to wander and the draft is not.
   */
  sender: ParcelParty;
  recipient: ParcelParty;
  /** What is in it, once they have said. */
  contents: string;
  /**
   * How big it is: `small`, `medium`, `large`, `extra` - or empty.
   *
   * EMPTY IS A QUESTION, not a size. A parcel nobody has sized adds nothing
   * to the journey, which is also what a small one adds, so an unanswered
   * question cannot overcharge. Booking refuses until it is answered.
   */
  size: string;
  /**
   * The zone this parcel is priced under: the recipient's, by name.
   *
   * On the draft and not on the customer, because a parcel goes where the
   * customer is not. A zone confirmed while sending something to Diamond
   * would otherwise price their own shopping as if they lived there.
   */
  zone: string;
  /**
   * When this draft was last touched, so a caller can ask how old it is.
   *
   * Exposed because a PIN GOES STALE and nothing was checking. A draft is
   * only cleared when a job is booked or a picker abandons it, so somebody
   * who pinned where they were standing and did not book still had that
   * coordinate on file — and the booking note read it out as "a location pin
   * they have already shared" however long ago it was.
   */
  updatedAt: string | null;
};

const NOBODY: ParcelParty = { name: '', address: '', phone: '' };

export function getParcelDraft(phone: string): ParcelDraft {
  const row = db.prepare(`SELECT * FROM parcel_drafts WHERE phone = ?`).get(phone) as
    | {
        pickup_lat: number | null;
        pickup_lng: number | null;
        pickup_label: string;
        dest_lat: number | null;
        dest_lng: number | null;
        dest_label: string;
        sender_name: string | null;
        sender_address: string | null;
        sender_phone: string | null;
        recipient_name: string | null;
        recipient_address: string | null;
        recipient_phone: string | null;
        contents: string | null;
        zone: string | null;
        size: string | null;
        updated_at: string | null;
      }
    | undefined;
  if (!row) {
    return {
      pickup: null,
      destination: null,
      sender: NOBODY,
      recipient: NOBODY,
      contents: '',
      zone: '',
      size: '',
      updatedAt: null,
    };
  }

  return {
    sender: {
      name: row.sender_name ?? '',
      address: row.sender_address ?? '',
      phone: row.sender_phone ?? '',
    },
    recipient: {
      name: row.recipient_name ?? '',
      address: row.recipient_address ?? '',
      phone: row.recipient_phone ?? '',
    },
    contents: row.contents ?? '',
    zone: row.zone ?? '',
    size: row.size ?? '',
    pickup:
      row.pickup_lat !== null && row.pickup_lng !== null
        ? { latitude: row.pickup_lat, longitude: row.pickup_lng, label: row.pickup_label ?? '' }
        : null,
    destination:
      row.dest_lat !== null && row.dest_lng !== null
        ? { latitude: row.dest_lat, longitude: row.dest_lng, label: row.dest_label ?? '' }
        : null,
    updatedAt: row.updated_at ?? null,
  };
}

/**
 * Files an incoming pin into the parcel being built.
 *
 * Pickup first, then destination, because that is the order a person describes
 * a journey in. Returns which slot it filled so the customer can be told —
 * silently overwriting the wrong one is how a parcel goes back where it came
 * from.
 */
export function addParcelPin(
  phone: string,
  pin: { latitude: number; longitude: number; label?: string },
  slot?: 'pickup' | 'destination',
): 'pickup' | 'destination' {
  const draft = getParcelDraft(phone);
  const target = slot ?? (draft.pickup === null ? 'pickup' : 'destination');

  db.prepare(
    `INSERT INTO parcel_drafts (phone, updated_at) VALUES (?, ?)
     ON CONFLICT(phone) DO NOTHING`,
  ).run(phone, nowIso());

  if (target === 'pickup') {
    db.prepare(
      `UPDATE parcel_drafts SET pickup_lat = ?, pickup_lng = ?, pickup_label = ?, updated_at = ?
        WHERE phone = ?`,
    ).run(pin.latitude, pin.longitude, pin.label ?? '', nowIso(), phone);
  } else {
    db.prepare(
      `UPDATE parcel_drafts SET dest_lat = ?, dest_lng = ?, dest_label = ?, updated_at = ?
        WHERE phone = ?`,
    ).run(pin.latitude, pin.longitude, pin.label ?? '', nowIso(), phone);
  }
  return target;
}

/**
 * Drops one end's pin.
 *
 * A passenger who says the spot they sent was wrong has said it is not
 * where they are, and a pin left in place would answer the next question
 * with the mistake — the same rule a refused checkout pin follows.
 */
export function clearParcelPin(phone: string, slot: 'pickup' | 'destination'): void {
  const columns =
    slot === 'pickup'
      ? 'pickup_lat = NULL, pickup_lng = NULL, pickup_label = \'\''
      : 'dest_lat = NULL, dest_lng = NULL, dest_label = \'\'';
  db.prepare(`UPDATE parcel_drafts SET ${columns}, updated_at = ? WHERE phone = ?`).run(
    nowIso(),
    phone,
  );
}

/**
 * Writes down one end of a parcel, once the customer has agreed it.
 *
 * One side at a time, and only what was given - a blank field leaves what was
 * there rather than erasing it, so correcting a telephone number does not lose
 * the address that was already right.
 */
/**
 * Is this the first time today this restaurant has been greeted in full?
 *
 * Asking and marking in one call, deliberately: two steps invite a road that
 * greets and forgets to write it down, and then every request of the evening
 * is a first one.
 *
 * The day is the day WHERE THE SHOP IS. In UTC the date turns over at eight in
 * the evening Guyana time, so a restaurant would be greeted afresh in the
 * middle of its busiest hour and never greeted at all the following morning.
 */
export function greetingDueToday(outletId: number): number {
  const today = dayAtTheShop();
  if (!today) return 0;
  const row = db
    .prepare(`SELECT greeted_on, greeted_count FROM outlets WHERE id = ?`)
    .get(outletId) as { greeted_on?: string; greeted_count?: number } | undefined;
  if (row === undefined) return 0;
  if ((row.greeted_on ?? '') === today) return 0;
  const nth = Number(row.greeted_count ?? 0) + 1;
  // AND THE DAY'S SHORT OPENINGS START OVER. Otherwise the second job of an
  // evening would open with wherever last night happened to leave the count.
  db.prepare(
    `UPDATE outlets SET greeted_on = ?, greeted_count = ?, asked_count = 0 WHERE id = ?`,
  ).run(today, nth, outletId);
  return nth;
}

/**
 * Which short opening this restaurant gets next, counting from one.
 *
 * Advanced on every ask, because this is the line a kitchen sees most: the
 * daily greeting shows once, and a restaurant sending eight jobs on a Friday
 * reads this one seven times in a single evening.
 */
export function nextAgainLine(outletId: number): number {
  const row = db.prepare(`SELECT asked_count FROM outlets WHERE id = ?`).get(outletId) as
    | { asked_count?: number }
    | undefined;
  const nth = Number(row?.asked_count ?? 0) + 1;
  db.prepare(`UPDATE outlets SET asked_count = ? WHERE id = ?`).run(nth, outletId);
  return nth;
}

/** Is this the first time today this kitchen has said it is open? Marks it too. */
export function openedFirstToday(outletId: number, today: string): boolean {
  if (!today) return false;
  const row = db.prepare(`SELECT opened_on FROM outlets WHERE id = ?`).get(outletId) as
    | { opened_on?: string }
    | undefined;
  if (row === undefined || (row.opened_on ?? '') === today) return false;
  db.prepare(`UPDATE outlets SET opened_on = ? WHERE id = ?`).run(today, outletId);
  return true;
}

/**
 * The next greeting for this kitchen out of the ones that suit the hour.
 *
 * Every one of them is sent before any comes round again. When they have all
 * been sent, only those are forgotten, so a kitchen that opened at noon once
 * does not lose its place in the morning's list.
 */
export function nextOpenGreeting(outletId: number, allowed: string[]): string {
  if (allowed.length === 0) return '';
  const row = db.prepare(`SELECT open_greetings_used AS used FROM outlets WHERE id = ?`).get(outletId) as
    | { used?: string }
    | undefined;
  if (row === undefined) return '';
  let used = String(row.used ?? '').split(',').filter(Boolean);
  let next = allowed.find((id) => !used.includes(id));
  if (!next) {
    // The last one sent stays out of the first pick, or it could follow itself.
    const last = used[used.length - 1];
    used = used.filter((id) => !allowed.includes(id));
    next = allowed.find((id) => id !== last) ?? allowed[0]!;
  }
  used.push(next);
  db.prepare(`UPDATE outlets SET open_greetings_used = ? WHERE id = ?`).run(used.join(','), outletId);
  return next;
}

/** The day the base was last told this kitchen had not written in, or ''. */
export function silenceToldOn(outletId: number): string {
  const row = db.prepare(`SELECT silence_told_on AS day FROM outlets WHERE id = ?`).get(outletId) as
    | { day?: string }
    | undefined;
  return row?.day ?? '';
}

export function markSilenceTold(outletId: number, today: string): void {
  db.prepare(`UPDATE outlets SET silence_told_on = ? WHERE id = ?`).run(today, outletId);
}

/** For the checks, which must be able to put a restaurant back to unmet. */
export function forgetTheGreeting(outletId: number): void {
  db.prepare(
    `UPDATE outlets SET greeted_on = '', greeted_count = 0, asked_count = 0 WHERE id = ?`,
  ).run(outletId);
}

/** Only the day, so the next greeting is due but the wording moves on. */
export function forgetTodaysGreeting(outletId: number): void {
  db.prepare(`UPDATE outlets SET greeted_on = '' WHERE id = ?`).run(outletId);
}

/**
 * Has this restaurant ever had a job booked?
 *
 * Two of the openings claim a history - "always a pleasure" and "thank you
 * for choosing us again" - and on a restaurant's very first request both are
 * untrue. A shop that notices gets the impression nobody is really reading,
 * so those two are held back until there is a history to speak of.
 */
export function outletHasHistory(outletId: number): boolean {
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM orders WHERE outlet_id = ?`)
    .get(outletId) as { n?: number } | undefined;
  return Number(row?.n ?? 0) > 0;
}

export function saveParcelParty(
  phone: string,
  side: 'sender' | 'recipient',
  party: { name?: string; address?: string; phone?: string },
): ParcelParty {
  db.prepare(
    `INSERT INTO parcel_drafts (phone, updated_at) VALUES (?, ?) ON CONFLICT(phone) DO NOTHING`,
  ).run(phone, nowIso());

  const had = getParcelDraft(phone)[side];
  const next: ParcelParty = {
    name: (party.name ?? '').trim() || had.name,
    address: (party.address ?? '').trim() || had.address,
    // Digits only, because that is how a number arrives on a webhook and how
    // the associate's card dials it.
    phone: (party.phone ?? '').replace(/[^0-9]/g, '') || had.phone,
  };

  db.prepare(
    `UPDATE parcel_drafts
        SET ${side}_name = ?, ${side}_address = ?, ${side}_phone = ?, updated_at = ?
      WHERE phone = ?`,
  ).run(next.name, next.address, next.phone, nowIso(), phone);
  return next;
}

/* ----------------------------------------------- lists the customer picks from */

export type NumberedPick = { position: number; kind: 'category' | 'product'; value: string; label: string };

/**
 * Remembers the list just put on the customer's screen.
 *
 * Numbering is the cheapest interface WhatsApp has - no buttons to run out
 * of, no list message to approve, and a customer can answer three of them in
 * one line. What it needs is a memory: "3" means the third aisle or the third
 * product depending on what was last sent, and the shop is the only one of
 * the two that can be sure which.
 *
 * Replaces whatever was there. Only the newest list is being read from, and
 * keeping the previous one invites answering it by accident a turn later.
 */
export function rememberNumberedList(
  phone: string,
  kind: 'category' | 'product',
  items: { value: string; label: string }[],
): void {
  db.prepare(`DELETE FROM numbered_lists WHERE phone = ?`).run(phone);
  const add = db.prepare(
    `INSERT INTO numbered_lists (phone, position, kind, value, label, shown_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const at = nowIso();
  items.forEach((item, i) => add.run(phone, i + 1, kind, item.value, item.label, at));
}

/**
 * How long a list stays answerable.
 *
 * It used to be for ever. Somebody who opened an aisle, wandered off and
 * messaged three days later with "a" had Cheddar Cheese put in their basket
 * against a list nobody could still see - silently, and with complete
 * confidence. Two hours is a shopping trip; past that the aisle is sent again
 * before a letter means anything, which costs one message and cannot put the
 * wrong thing in a bag.
 */
export const LIST_TTL_MS = 2 * 60 * 60 * 1000;

function listIsFresh(shownAt: string, now = Date.now()): boolean {
  const at = new Date(shownAt).getTime();
  return Number.isFinite(at) && now - at <= LIST_TTL_MS;
}

/** What the customer's letter or number refers to, while the list is fresh. */
export function numberedPick(phone: string, position: number): NumberedPick | null {
  const row = db
    .prepare(
      `SELECT position, kind, value, label, shown_at AS shownAt
         FROM numbered_lists WHERE phone = ? AND position = ?`,
    )
    .get(phone, position) as (NumberedPick & { shownAt: string }) | undefined;
  if (!row || !listIsFresh(row.shownAt)) return null;
  return { position: row.position, kind: row.kind, value: row.value, label: row.label };
}

/** The whole list, for telling somebody what their letter could have been. */
export function numberedList(phone: string): NumberedPick[] {
  return (
    db
      .prepare(
        `SELECT position, kind, value, label, shown_at AS shownAt
           FROM numbered_lists WHERE phone = ? ORDER BY position ASC`,
      )
      .all(phone) as unknown as (NumberedPick & { shownAt: string })[]
  )
    .filter((r) => listIsFresh(r.shownAt))
    .map((r) => ({ position: r.position, kind: r.kind, value: r.value, label: r.label }));
}

/* ------------------------------------------------------- asking for a person */

export type HelpRequest = {
  id: number;
  phone: string;
  summary: string;
  urgent: boolean;
  createdAt: string;
};

/**
 * Writes down a customer's request for a person, before anyone is told.
 *
 * Recorded first and delivered second, because the delivery is the part that
 * fails: no staff number configured, a shut 24-hour window, a refused send.
 * The shop used to report every request as passed on regardless - the
 * notification was fired off without waiting for the answer - so a customer
 * was told their number had gone to the manager while the log said nobody had
 * been told. This is what makes the promise true.
 */
export function recordHelpRequest(phone: string, summary: string, urgent: boolean): number {
  const row = db
    .prepare(
      `INSERT INTO help_requests (phone, summary, urgent, created_at)
       VALUES (?, ?, ?, ?) RETURNING id`,
    )
    .get(phone, summary.slice(0, 800), urgent ? 1 : 0, nowIso()) as { id: number };
  return row.id;
}

export function markHelpDelivered(id: number): void {
  db.prepare(`UPDATE help_requests SET delivered_at = ? WHERE id = ? AND delivered_at = ''`).run(
    nowIso(),
    id,
  );
}

/** Requests nobody has received yet, oldest first. */
export function pendingHelpRequests(limit = 20): HelpRequest[] {
  return (
    db
      .prepare(
        `SELECT id, phone, summary, urgent, created_at AS createdAt
           FROM help_requests WHERE delivered_at = '' ORDER BY id ASC LIMIT ?`,
      )
      .all(limit) as unknown as {
        id: number;
        phone: string;
        summary: string;
        urgent: number;
        createdAt: string;
      }[]
  ).map((r) => ({ ...r, urgent: Boolean(r.urgent) }));
}

export function pendingHelpCount(): number {
  return (
    db.prepare(`SELECT COUNT(*) AS n FROM help_requests WHERE delivered_at = ''`).get() as {
      n: number;
    }
  ).n;
}

/** The zone the parcel is priced under, once the customer has agreed it. */
export function setParcelZone(phone: string, place: string): void {
  db.prepare(
    `INSERT INTO parcel_drafts (phone, zone, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET zone = excluded.zone, updated_at = excluded.updated_at`,
  ).run(phone, place, nowIso());
}

/** What is in the parcel, kept with the rest of the draft. */
export function saveParcelContents(phone: string, contents: string): void {
  db.prepare(
    `INSERT INTO parcel_drafts (phone, contents, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET contents = excluded.contents, updated_at = excluded.updated_at`,
  ).run(phone, contents.trim(), nowIso());
}

/**
 * How big the parcel is, kept with the rest of the draft.
 *
 * On the DRAFT and not on the customer, for the same reason the zone is: the
 * next parcel this person sends is a different parcel, and somebody who sent
 * a barrel at Christmas must not have an envelope priced as one in March.
 */
export function saveParcelSize(phone: string, size: string): void {
  db.prepare(
    `INSERT INTO parcel_drafts (phone, size, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET size = excluded.size, updated_at = excluded.updated_at`,
  ).run(phone, size.trim(), nowIso());
}

/**
 * Remembers that the shop has asked where exactly to collect them.
 *
 * Kept on the draft rather than against the customer, so it goes when the
 * draft goes: the next trip starts with the question unasked.
 */
export function notePickupAsked(phone: string): void {
  db.prepare(
    `INSERT INTO parcel_drafts (phone, pickup_asked_at, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET pickup_asked_at = excluded.pickup_asked_at,
       updated_at = excluded.updated_at`,
  ).run(phone, nowIso(), nowIso());
}

export function pickupAsked(phone: string): boolean {
  const row = db
    .prepare(`SELECT pickup_asked_at AS asked FROM parcel_drafts WHERE phone = ?`)
    .get(phone) as { asked: string } | undefined;
  return (row?.asked ?? '') !== '';
}

export function clearParcelDraft(phone: string): void {
  db.prepare(`DELETE FROM parcel_drafts WHERE phone = ?`).run(phone);
}

/** Records which delivery associate an order went to, so a second alert cannot send two. */
/**
 * The last job this associate actually finished, if any.
 *
 * Where somebody ended up, rather than where their phone last said they were.
 * A drop-off is a fact with a time on it: they were at that address, and the
 * order says when. A shared pin is a courtesy that goes stale silently.
 *
 * Either end of a parcel counts - whoever uplifted it may not be whoever
 * delivered it, and both of them were there.
 */
export function lastDelivered(phone: string): OrderRecord | null {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const row = db
    .prepare(
      `SELECT * FROM orders
        WHERE status = 'delivered'
          AND delivered_at <> ''
          AND (driver_phone = ? OR uplifted_by = ?)
        ORDER BY delivered_at DESC LIMIT 1`,
    )
    .get(digits, digits) as Parameters<typeof hydrateOrder>[0] | undefined;
  return row ? hydrateOrder(row) : null;
}

/**
 * Records that the car has reached the pickup.
 *
 * Idempotent, like the waiting clock: a driver who taps twice because
 * nothing seemed to happen must not move the time they arrived.
 */
export function markArrivedAtPickup(orderNo: string): string {
  const order = findOrder(orderNo);
  if (!order || order.kind !== 'taxi') return '';
  if (order.arrivedAt) return order.arrivedAt;

  const now = nowIso();
  db.prepare(`UPDATE orders SET arrived_at = ? WHERE order_no = ?`).run(now, orderNo);
  recordEvent(orderNo, 'at the pickup', '', 'the car reached the collection point');
  return now;
}

/* ------------------------------------------------------------ taxi waiting */

/**
 * Starts the clock on a stop the passenger asked for.
 *
 * Idempotent: tapping it twice keeps the first time. A driver who taps again
 * because nothing seemed to happen must not quietly restart their own clock
 * and lose the minutes already run.
 */
export function startWaiting(orderNo: string): string {
  const order = findOrder(orderNo);
  if (!order || order.kind !== 'taxi') return '';
  if (order.waitingSince) return order.waitingSince;

  const now = nowIso();
  db.prepare(`UPDATE orders SET waiting_since = ? WHERE order_no = ?`).run(now, orderNo);
  recordEvent(orderNo, 'waiting', '', 'stopped at the passenger’s request');
  return now;
}

/**
 * Stops it, adding the minutes to the trip's total.
 *
 * Rounded DOWN. The figure decides money, and a driver who taps a few
 * seconds late should not push a passenger into the next block — the
 * rounding goes to the person who did not do the tapping.
 */
export function stopWaiting(orderNo: string, at = new Date()): { added: number; total: number } {
  const order = findOrder(orderNo);
  if (!order || !order.waitingSince) {
    return { added: 0, total: order?.waitedMinutes ?? 0 };
  }

  const ms = at.getTime() - new Date(order.waitingSince).getTime();
  const added = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 60_000)) : 0;
  const total = order.waitedMinutes + added;

  db.prepare(
    `UPDATE orders SET waited_minutes = ?, waiting_since = '' WHERE order_no = ?`,
  ).run(total, orderNo);
  recordEvent(orderNo, 'moving', '', `${added} min waited, ${total} in total`);
  return { added, total };
}

/* ---------------------------------------------------------------- rewards */

/** Every point this customer has, earned less spent. */
export function pointsBalance(phone: string): number {
  const row = db
    .prepare(`SELECT COALESCE(SUM(points), 0) AS n FROM points_ledger WHERE phone = ?`)
    .get(phone.replace(/[^0-9]/g, '')) as { n: number };
  return row.n;
}

/**
 * Credits an order's points, once.
 *
 * Idempotent through the ledger's own unique index rather than through a flag
 * on the order: a delivery notice that is re-sent, a status re-applied by a
 * dispatcher, a retry after a crash - all of them land here, and only the
 * first one writes a row.
 *
 * Returns what was awarded, or 0 if this order had already earned.
 */
/**
 * What to call whoever stands at this number's door.
 *
 * Her name is on the job her restaurant telephoned in - dictated to a cook
 * and typed in by them - and nowhere else, because she has no record of her
 * own with this shop until she writes to it. Read, not written: putting it on
 * her customer row would take her out of the welcome gift, which is offered
 * to the people the shop does NOT know by name.
 *
 * Most recent first, so a woman who has moved or married is greeted the way
 * the last delivery to her had her.
 */
export function nameAtTheDoor(phone: string): string {
  const digits = String(phone ?? '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  const row = db
    .prepare(
      `SELECT COALESCE(NULLIF(recipient_name, ''), customer_name) AS name
         FROM orders
        WHERE ? IN (recipient_phone, contact_phone, phone)
          AND COALESCE(NULLIF(recipient_name, ''), customer_name) <> ''
        ORDER BY id DESC
        LIMIT 1`,
    )
    .get(digits) as { name?: string } | undefined;
  return (row?.name ?? '').trim();
}

/**
 * WHO IS AT THE DOOR, or nothing where this shop was never told.
 *
 * Reported from the live base about UPL-00109: the associate's card read
 * "Type the four-digit code from A to close it." A is the restaurant - the
 * first word of "A Taste of Guyana Roti Shop & Bakery" - because the kitchen
 * booked that delivery without naming the person receiving it, and every one
 * of these lines fell back to `customerName`, which on a telephoned-in job is
 * the KITCHEN. On an ordinary order that fallback is right: the buyer is the
 * one at the door. On a job booked for somebody else it is a different person
 * entirely, and naming them is worse than naming nobody.
 *
 * Returns '' rather than a guess, so each line says it in its own words: an
 * associate reads "the customer", the base's own listings read "name not
 * given", which is a fact worth seeing rather than a blank.
 */
export function atTheDoorName(order: OrderRecord): string {
  const named = (order.recipientName ?? '').trim();
  if (named) return named;
  return order.kind === 'uplift' || order.kind === 'parcel'
    ? ''
    : (order.customerName ?? '').trim();
}

/**
 * WHOSE MONEY IT WAS.
 *
 * The scheme pays back a share of what somebody paid to be carried, so it has
 * to credit whoever handed the money over. On every kind that is the number
 * that booked the job - the shopper, the passenger, the buyer, the sender who
 * settled a parcel's fee at the uplift.
 *
 * On a telephoned-in delivery it is not. The kitchen books it and the
 * CUSTOMER pays, $500 in cash at the door, which is what the associate's card
 * has always said: "Collect $500 from the customer". Measured on UPL-00059 -
 * delivered, $500 collected at the door, and the restaurant 50 points better
 * off while the woman who paid held none. Twenty deliveries booked for other
 * people and a kitchen has a $500 credit of somebody else's making.
 *
 * NOT "the recipient earns", which is the fix that walks into the next trap:
 * on an order somebody buys for another person - a meal sent to a mother, a
 * parcel to a cousin - the buyer paid, and handing their balance to whoever
 * opened the door takes points off the person who earned them.
 *
 * Confirmed with Patrice on 17 December: restaurants never pay the delivery
 * charge, the customer always does. Nothing in the order records that, which
 * is why it is written down here.
 */
export function paidTheDelivery(order: OrderRecord): string {
  const who =
    order.kind === 'uplift'
      ? order.recipientPhone || order.contactPhone || order.phone
      : order.phone;
  return who.replace(/[^0-9]/g, '');
}

export function awardPoints(orderNo: string): number {
  const order = findOrder(orderNo);
  if (!order || order.status !== 'delivered') return 0;

  // What the shop charged to move them or their things: the delivery fee on
  // an order, the fee on a parcel, and on a taxi the WHOLE trip — the fare
  // and the waiting together.
  //
  // The waiting was left out at first on the reasoning that the driver
  // settles it. So they do, and they settle the fare too; what the passenger
  // paid to be carried is both, and a scheme that gives back a share of it
  // should count what they actually paid. The amount is the shop's own
  // arithmetic over minutes the shop recorded, so there is nothing to guess.
  const charged =
    order.kind === 'taxi'
      ? order.quotedFare + waitingCharge(order.waitedMinutes)
      : order.deliveryFee;
  const points = pointsFor(charged);
  if (points <= 0) return 0;

  const done = db
    .prepare(
      `INSERT OR IGNORE INTO points_ledger (phone, order_no, points, reason, created_at)
       VALUES (?, ?, ?, 'earned', ?)`,
    )
    .run(paidTheDelivery(order), orderNo, points, nowIso());
  return done.changes > 0 ? points : 0;
}

export type ReturnLeg = {
  orderNo: string;
  place: string;
  freeAt: string;
  driverPhone: string;
  claimedBy: string;
};

/**
 * Writes down that a car will be free somewhere, at about a time.
 *
 * One row per job. Re-booking the same job rewrites it rather than adding a
 * second, because the destination can change mid-trip and the old row would
 * send somebody to a kerb the car is no longer driving to.
 */
export function noteCarGoingOut(
  orderNo: string,
  place: string,
  freeAt: Date,
  driverPhone = '',
  now = new Date(),
): void {
  const where = place.trim();
  if (!orderNo.trim() || !where) return;
  db.prepare(
    `INSERT INTO return_legs (order_no, place, free_at, driver_phone, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(order_no) DO UPDATE SET place = excluded.place,
       free_at = excluded.free_at, driver_phone = excluded.driver_phone`,
  ).run(orderNo, where, freeAt.toISOString(), driverPhone.replace(/[^0-9]/g, ''), now.toISOString());
}

/** The trip is over, so the car is not coming free there any more. */
export function clearCarGoingOut(orderNo: string): void {
  db.prepare(`DELETE FROM return_legs WHERE order_no = ?`).run(orderNo);
}

/**
 * Cars due to be free somewhere, soonest first.
 *
 * Where is not asked here. Which of them is near enough to answer a
 * particular pickup is a question about coordinates, and that lives with
 * the coordinates rather than in SQL.
 *
 * Only the unclaimed ones, and only inside the window: a car due in six
 * hours is not an answer to somebody standing on a road now, and one due
 * forty minutes ago has either gone or is late, neither of which is
 * something to offer a stranger.
 */
export function carsComingFree(
  now = new Date(),
  aheadMinutes = 240,
  lateMinutes = 20,
): ReturnLeg[] {
  const from = new Date(now.getTime() - lateMinutes * 60_000).toISOString();
  const to = new Date(now.getTime() + aheadMinutes * 60_000).toISOString();
  return db
    .prepare(
      `SELECT order_no AS orderNo, place, free_at AS freeAt, driver_phone AS driverPhone,
              claimed_by AS claimedBy
         FROM return_legs
        WHERE claimed_by = '' AND free_at >= ? AND free_at <= ?
        ORDER BY free_at ASC`,
    )
    .all(from, to) as unknown as ReturnLeg[];
}

/** Everything on the board, for staff to look at. */
export function returnLegsOpen(now = new Date()): ReturnLeg[] {
  return db
    .prepare(
      `SELECT order_no AS orderNo, place, free_at AS freeAt, driver_phone AS driverPhone,
              claimed_by AS claimedBy
         FROM return_legs WHERE free_at >= ? ORDER BY free_at ASC`,
    )
    .all(new Date(now.getTime() - 60 * 60_000).toISOString()) as unknown as ReturnLeg[];
}

/**
 * Spoken for, once.
 *
 * Returns false when somebody else got there first, which is the whole
 * point of checking: two passengers told the same car is coming is one
 * passenger left on a road.
 */
export function claimReturnLeg(orderNo: string, phone: string): boolean {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return false;
  const done = db
    .prepare(`UPDATE return_legs SET claimed_by = ? WHERE order_no = ? AND claimed_by = ''`)
    .run(digits, orderNo);
  return done.changes > 0;
}

/**
 * The welcome gift, credited once per number, on the first delivery that
 * actually arrived.
 *
 * Paid for a NAME. The base already had their number from WhatsApp, so the
 * name is the one thing it could not know and the only thing registration
 * ever meant here — which is why there is no sign-up screen to go with it.
 *
 * On arrival rather than on the name, for the same reason every other point
 * in this scheme waits: a gift that pays out on a word typed into a chat is
 * a gift to anybody with a spare SIM. On arrival it costs nothing that was
 * not already spent serving a real customer at a real door.
 *
 * Once per number for ever, enforced by the ledger's own unique index over
 * (order_no, reason) rather than by a flag somebody has to remember to set.
 * The row's order_no is a sentinel carrying the phone, so the index itself
 * does the counting; the delivery that triggered it goes in `on_order`.
 */
export function awardWelcomePoints(orderNo: string, points: number): number {
  if (points <= 0) return 0;
  const order = findOrder(orderNo);
  if (!order || order.status !== 'delivered') return 0;

  // The same payer as the earning beside it: a welcome gift credited to the
  // kitchen that booked a stranger's delivery is the same fault twice.
  const digits = paidTheDelivery(order);
  if (!digits) return 0;

  const customer = getCustomer(digits);
  if (!(customer.name ?? '').trim()) return 0;

  const done = db
    .prepare(
      `INSERT OR IGNORE INTO points_ledger
         (phone, order_no, points, reason, on_order, created_at)
       VALUES (?, ?, ?, 'welcome', ?, ?)`,
    )
    .run(digits, `WELCOME-${digits}`, points, orderNo, nowIso());
  return done.changes > 0 ? points : 0;
}

/** What the welcome gift put on this delivery, if it landed on this one. */
export function welcomePointsOn(orderNo: string): number {
  const row = db
    .prepare(`SELECT points FROM points_ledger WHERE on_order = ? AND reason = 'welcome'`)
    .get(orderNo) as { points: number } | undefined;
  return row?.points ?? 0;
}

/** Whether this number has already had it. */
export function welcomePointsGiven(phone: string): boolean {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return false;
  const row = db
    .prepare(`SELECT 1 FROM points_ledger WHERE order_no = ? AND reason = 'welcome'`)
    .get(`WELCOME-${digits}`) as unknown;
  return Boolean(row);
}

/**
 * Takes points off a customer for an order, refusing to overdraw.
 *
 * Checked and written in one transaction. Two orders placed in the same
 * second from the same phone would otherwise both read the same balance and
 * both spend it.
 */
export function spendPoints(phone: string, orderNo: string, points: number): boolean {
  const digits = phone.replace(/[^0-9]/g, '');
  if (points <= 0) return false;

  db.exec('BEGIN IMMEDIATE');
  try {
    const have = pointsBalance(digits);
    if (have < points) {
      db.exec('ROLLBACK');
      return false;
    }
    const done = db
      .prepare(
        `INSERT OR IGNORE INTO points_ledger (phone, order_no, points, reason, created_at)
         VALUES (?, ?, ?, 'spent', ?)`,
      )
      .run(digits, orderNo, -points, nowIso());
    db.exec('COMMIT');
    return done.changes > 0;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Puts spent points back when the order they paid for never happened. */
export function refundPoints(orderNo: string): number {
  const row = db
    .prepare(
      `SELECT phone, points FROM points_ledger WHERE order_no = ? AND reason = 'spent'`,
    )
    .get(orderNo) as { phone: string; points: number } | undefined;
  if (!row) return 0;

  const given = db
    .prepare(
      `INSERT OR IGNORE INTO points_ledger (phone, order_no, points, reason, created_at)
       VALUES (?, ?, ?, 'refunded', ?)`,
    )
    .run(row.phone, orderNo, -row.points, nowIso());
  return given.changes > 0 ? -row.points : 0;
}

/** What this order earned, once it has been credited. 0 before that. */
export function pointsEarnedOn(orderNo: string): number {
  const row = db
    .prepare(`SELECT points FROM points_ledger WHERE order_no = ? AND reason = 'earned'`)
    .get(orderNo) as { points: number } | undefined;
  return row?.points ?? 0;
}

export type PointsLine = {
  orderNo: string;
  points: number;
  reason: string;
  createdAt: string;
};

/** The customer's own statement, newest first. */
export function pointsHistory(phone: string, limit = 10): PointsLine[] {
  return db
    .prepare(
      `SELECT order_no AS orderNo, points, reason, created_at AS createdAt
         FROM points_ledger WHERE phone = ? ORDER BY id DESC LIMIT ?`,
    )
    .all(phone.replace(/[^0-9]/g, ''), limit) as unknown as PointsLine[];
}

/* ---------------------------------------------------------------- ratings */

export type Rating = {
  orderNo: string;
  phone: string;
  stars: number;
  comment: string;
  askedAt: string;
  answeredAt: string;
};

/**
 * Writes down that the question went out. One row per order, ever.
 *
 * The kind is copied onto the row rather than read back off the order,
 * because the quiet period is per service and has to keep working for a job
 * that has since been archived or cleared.
 */
export function recordRatingAsk(orderNo: string, phone: string, kind = ''): void {
  db.prepare(
    `INSERT INTO ratings (order_no, phone, kind, asked_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(order_no) DO NOTHING`,
  ).run(orderNo, phone.replace(/[^0-9]/g, ''), kind, nowIso());
}

export function ratingFor(orderNo: string): Rating | null {
  const row = db
    .prepare(
      `SELECT order_no AS orderNo, phone, stars, comment,
              asked_at AS askedAt, answered_at AS answeredAt
         FROM ratings WHERE order_no = ?`,
    )
    .get(orderNo) as Rating | undefined;
  return row ?? null;
}

/**
 * When this customer was last asked about THIS service.
 *
 * Per service, not per customer. A quiet period that covered everything meant
 * a grocery order on Monday silenced the taxi on Thursday - and a ride is the
 * one job where nobody from the shop ever sees the customer, so it is the
 * last thing that should be silenced by a bag of rice.
 *
 * Passing no kind asks the old question, across everything, which is what a
 * caller wants when it is checking whether this customer has ever been asked
 * at all.
 */
export function lastRatingAsk(phone: string, kind = ''): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const row = kind
    ? (db
        .prepare(`SELECT MAX(asked_at) AS at FROM ratings WHERE phone = ? AND kind = ?`)
        .get(digits, kind) as { at: string | null } | undefined)
    : (db
        .prepare(`SELECT MAX(asked_at) AS at FROM ratings WHERE phone = ?`)
        .get(digits) as { at: string | null } | undefined);
  return row?.at ?? '';
}

/**
 * The question still waiting on this customer, if it is still live.
 *
 * Time-limited on purpose. "4" means four stars for the couple of hours after
 * the shop asks and means the fourth aisle for ever afterwards, and a window
 * that never closed would quietly eat a digit the customer meant as a choice.
 */
export function pendingRating(phone: string, ttlMs: number, now = Date.now()): Rating | null {
  const row = db
    .prepare(
      `SELECT order_no AS orderNo, phone, stars, comment,
              asked_at AS askedAt, answered_at AS answeredAt
         FROM ratings
        WHERE phone = ? AND stars = 0
        ORDER BY asked_at DESC LIMIT 1`,
    )
    .get(phone.replace(/[^0-9]/g, '')) as Rating | undefined;
  if (!row) return null;
  return now - new Date(row.askedAt).getTime() <= ttlMs ? row : null;
}

/**
 * A poor rating whose words have been asked for and not yet given.
 *
 * The next thing they write is the complaint, so this is read before anything
 * else a customer might be in the middle of.
 */
export function awaitingComment(phone: string, ttlMs: number, now = Date.now()): Rating | null {
  const row = db
    .prepare(
      `SELECT order_no AS orderNo, phone, stars, comment,
              asked_at AS askedAt, answered_at AS answeredAt
         FROM ratings
        WHERE phone = ? AND stars > 0 AND comment = '' AND commented_at = ''
        ORDER BY answered_at DESC LIMIT 1`,
    )
    .get(phone.replace(/[^0-9]/g, '')) as Rating | undefined;
  if (!row || !row.answeredAt) return null;
  return now - new Date(row.answeredAt).getTime() <= ttlMs ? row : null;
}

/**
 * Lets go of a question the customer answered with something else.
 *
 * -1 rather than a flag: it is not a rating, every report counts only stars
 * above zero, and the row still says the question was asked - which is what
 * stops the shop asking the same customer again next week.
 */
export function closeRatingUnanswered(orderNo: string): void {
  db.prepare(
    `UPDATE ratings SET stars = -1, answered_at = ?, commented_at = ?
      WHERE order_no = ? AND stars = 0`,
  ).run(nowIso(), nowIso(), orderNo);
}

export function saveStars(orderNo: string, stars: number): void {
  db.prepare(
    `UPDATE ratings SET stars = ?, answered_at = ? WHERE order_no = ? AND stars = 0`,
  ).run(Math.max(1, Math.min(5, Math.round(stars))), nowIso(), orderNo);
}

/**
 * Saves what they wrote, and closes the question either way.
 *
 * `commented_at` is stamped even for an empty comment, so a customer who was
 * asked and said nothing is not asked again by the next message they send.
 */
export function saveRatingComment(orderNo: string, comment: string): void {
  db.prepare(`UPDATE ratings SET comment = ?, commented_at = ? WHERE order_no = ?`).run(
    comment.trim().slice(0, 500),
    nowIso(),
    orderNo,
  );
}

export type RatedOrder = Rating & { driverName: string; outletName: string };

/** Every rating since a date, with enough of the order to group them by. */
export function ratingsSince(since: Date): RatedOrder[] {
  return db
    .prepare(
      `SELECT r.order_no AS orderNo, r.phone, r.stars, r.comment,
              r.asked_at AS askedAt, r.answered_at AS answeredAt,
              COALESCE(o.driver_name, '') AS driverName,
              COALESCE(o.outlet_name, '') AS outletName
         FROM ratings r
         LEFT JOIN orders o ON o.order_no = r.order_no
        WHERE r.asked_at >= ?
        ORDER BY r.asked_at DESC`,
    )
    .all(since.toISOString()) as unknown as RatedOrder[];
}

export type Associate = {
  phone: string;
  name: string;
  vehicle: string;
  active: number;
  /** The place they work from, as the tariff spells it. '' until it is set. */
  basePlace: string;
};

/**
 * Clocks an associate on or off.
 *
 * Upserts, because duty has to work for somebody who is in DRIVER_NUMBERS but
 * not yet in the directory - which is every associate until ASSOCIATES is
 * set. A row with no name is still a row that can hold a shift.
 */
export function setDuty(phone: string, on: boolean): void {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return;
  const now = nowIso();

  db.prepare(
    `INSERT INTO associates (phone, name, vehicle, active, on_duty_at, duty_asked_at, updated_at)
     VALUES (?, '', '', 1, ?, '', ?)
     ON CONFLICT(phone) DO UPDATE SET on_duty_at = excluded.on_duty_at,
       -- A new stretch deserves a new question, and clocking off ends the
       -- one outstanding. Either way the last asking belongs to a shift that
       -- is over.
       duty_asked_at = '', updated_at = excluded.updated_at`,
  ).run(digits, on ? now : '', now);

  // The log of stretches worked, kept alongside the current state. One
  // answers "are they working"; only the other can answer "for how long
  // today", which is the question a limit actually needs.
  if (on) {
    const open = db
      .prepare(`SELECT id FROM associate_shifts WHERE phone = ? AND ended_at = '' LIMIT 1`)
      .get(digits);
    // Clocking on twice does not start a second shift on top of the first.
    if (!open) {
      db.prepare(`INSERT INTO associate_shifts (phone, started_at) VALUES (?, ?)`).run(digits, now);
    }
  } else {
    db.prepare(`UPDATE associate_shifts SET ended_at = ? WHERE phone = ? AND ended_at = ''`).run(
      now,
      digits,
    );
  }
}

/**
 * Hours worked in the last 24, counting every stretch rather than the current
 * one.
 *
 * A shift still running counts up to now. A shift nobody closed counts only as
 * far as it would have lapsed - somebody who forgot to clock off last night
 * did not thereby work all night, and banking those hours would lock them out
 * of a shift they are entitled to.
 */
/**
 * Each stretch worked, with an end that can be relied on.
 *
 * A stretch still running has no recorded end, and three things can have
 * stopped it: the clock, the twelve-hour lapse, or the day's cap. The cap is
 * the subtle one. It takes somebody off duty without closing their shift, so a
 * row left open would go on accruing hours they did not work - and those
 * phantom hours sit in the rolling window keeping them off duty long after
 * they should be back.
 *
 * So an open stretch ends at the earliest of: now, when it would lapse, and
 * the moment it carried them to the day's limit.
 */
function effectiveShifts(
  phone: string,
  now: Date,
): { from: number; to: number }[] {
  const rows = db
    .prepare(
      `SELECT started_at AS startedAt, ended_at AS endedAt FROM associate_shifts
        WHERE phone = ? ORDER BY started_at ASC`,
    )
    .all(phone.replace(/[^0-9]/g, '')) as unknown as { startedAt: string; endedAt: string }[];

  const { lapseHours, maxPerDay } = dutyLimits(now);
  const lapseMs = lapseHours * 3600_000;
  const limitMs = maxPerDay > 0 ? maxPerDay * 3600_000 : Infinity;
  const windowStart = now.getTime() - 24 * 3600_000;

  const out: { from: number; to: number }[] = [];
  let running = 0;

  for (const row of rows) {
    const from = new Date(row.startedAt).getTime();
    if (!Number.isFinite(from)) continue;

    let to: number;
    if (row.endedAt) {
      to = new Date(row.endedAt).getTime();
      if (!Number.isFinite(to)) continue;
    } else {
      // Whichever stopped them first.
      const room = Math.max(0, limitMs - running);
      to = Math.min(now.getTime(), from + lapseMs, from + room);
    }

    out.push({ from, to });
    const inWindow = Math.min(to, now.getTime()) - Math.max(from, windowStart);
    if (inWindow > 0) running += inWindow;
  }
  return out;
}

/**
 * Hours worked in the last 24, counting every stretch rather than the current
 * one. A limit that reset each time somebody clocked off would be no limit:
 * four hours on, off, then twelve more.
 */
export function hoursWorkedToday(phone: string, now = new Date()): number {
  const windowStart = now.getTime() - 24 * 3600_000;
  let worked = 0;
  for (const { from, to } of effectiveShifts(phone, now)) {
    const overlap = Math.min(to, now.getTime()) - Math.max(from, windowStart);
    if (overlap > 0) worked += overlap;
  }
  return worked / 3600_000;
}

/**
 * When somebody who has hit the cap may work again.
 *
 * Worked out by stepping to the moment each past stretch falls out of the
 * rolling window, rather than guessing at an interval. Null when they are not
 * capped.
 */
export function canWorkAgainAt(phone: string, now = new Date()): Date | null {
  const limit = dutyLimits(now).maxPerDay;
  if (limit <= 0 || hoursWorkedToday(phone, now) < limit) return null;

  const shifts = effectiveShifts(phone, now);
  // A minute past the moment a stretch leaves the window, so the comparison
  // is not decided by whether it lands exactly on the boundary.
  const candidates = shifts
    .map((sft) => new Date(sft.from + 24 * 3600_000 + 60_000))
    .filter((d) => d > now)
    .sort((a, b) => a.getTime() - b.getTime());

  for (const candidate of candidates) {
    if (hoursWorkedToday(phone, candidate) < limit) return candidate;
  }
  return null;
}

/**
 * When they clocked on, or empty for off duty.
 *
 * A shift older than the limit reads as off without anything having to sweep
 * for it. The expiry is worked out here, once, so no caller can forget it and
 * send a job to somebody who went home last night.
 */
export function onDutySince(phone: string, now = new Date()): string {
  const row = db
    .prepare(`SELECT on_duty_at AS at FROM associates WHERE phone = ?`)
    .get(phone.replace(/[^0-9]/g, '')) as { at: string } | undefined;
  if (!row?.at) return '';

  const since = new Date(row.at).getTime();
  if (!Number.isFinite(since)) return '';
  const lapsed = now.getTime() - since > dutyLimits(now).lapseHours * 3600_000;
  return lapsed ? '' : row.at;
}

/**
 * Whether anybody is on the road right now.
 *
 * The question behind it is whether the shop can deliver at all. An order
 * taken with nobody out is food packed for a counter: it sits at `ready`
 * until somebody clocks on, and the customer waits without being told why.
 *
 * Counted from the directory, so somebody deactivated is not counted however
 * recently they clocked on, and the twelve-hour cap applies as everywhere
 * else - a shift that has run out is not duty.
 */
/**
 * Who is near the end of their clock-in and has not been asked about it.
 *
 * The clock-in lapses on its own so that a forgotten shift does not send job
 * cards at three in the morning. For somebody still out working, though, that
 * lapse is silent: the jobs simply stop, and the first they know of it is an
 * hour of quiet. So they are asked shortly before it happens, and a tap keeps
 * them working.
 *
 * The window is deliberately short on both sides. Asking early is the point;
 * asking hours late would reach somebody who went home at midnight, which is
 * the fault the lapse exists to prevent. If the process is down for the whole
 * window the question is missed and the driver clocks on as they do today —
 * a missed question, not a wrong one.
 */
export function checkInDue(graceMinutes: number, now = new Date()): string[] {
  if (graceMinutes <= 0) return [];

  const lapseMs = dutyLimits(now).lapseHours * 3600_000;
  const graceMs = graceMinutes * 60_000;

  return associateNumbers().filter((phone) => {
    const row = db
      .prepare(
        `SELECT on_duty_at AS since, duty_asked_at AS asked FROM associates WHERE phone = ?`,
      )
      .get(phone.replace(/[^0-9]/g, '')) as { since: string; asked: string } | undefined;
    if (!row?.since) return false;

    const since = new Date(row.since).getTime();
    if (!Number.isFinite(since)) return false;

    // Already asked about THIS stretch. A clock-in later than the question
    // is a new stretch, so the question comes round again.
    if (row.asked && new Date(row.asked).getTime() >= since) return false;

    const elapsed = now.getTime() - since;
    return elapsed >= lapseMs - graceMs && elapsed <= lapseMs + graceMs;
  });
}

/** Said once per stretch. Stamped before the send, like every other sweep. */
export function markCheckInAsked(phone: string, now = new Date()): void {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return;
  db.prepare(`UPDATE associates SET duty_asked_at = ?, updated_at = ? WHERE phone = ?`).run(
    now.toISOString(),
    nowIso(),
    digits,
  );
}

/** When the shop last asked them, or empty. For the suite and for /health. */
export function dutyAskedAt(phone: string): string {
  const row = db
    .prepare(`SELECT duty_asked_at AS asked FROM associates WHERE phone = ?`)
    .get(phone.replace(/[^0-9]/g, '')) as { asked: string } | undefined;
  return row?.asked ?? '';
}

export function onDutyCount(now = new Date()): number {
  return associateNumbers().filter((phone) => isOnDuty(phone, now)).length;
}

export type WaitingCustomer = {
  phone: string;
  /** 'grocery' | 'restaurant' | 'parcel' | 'taxi' — what they were refused. */
  service: string;
  /** What they asked for, in the shop's words, as it stood when refused. */
  summary: string;
  /** What the booking needs to be picked up again, as JSON. May be empty. */
  payload: string;
  askedAt: string;
  toldAt: string;
};

/**
 * Somebody turned away because nobody was on the road.
 *
 * Written at the moment of refusal and nowhere else: a customer the shop
 * merely WARNED, before they had asked for anything, is not waiting for
 * anything. Only a booking that was refused puts somebody on this list.
 *
 * Asking again replaces the row rather than adding one. A passenger who
 * tries three times is one passenger waiting for one car, and the newest
 * wording of what they want is the right one to read back.
 */
export function noteWaiting(
  phone: string,
  service: string,
  summary: string,
  payload = '',
): void {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return;
  db.prepare(
    `INSERT INTO waiting_customers (phone, service, summary, payload, asked_at, told_at)
     VALUES (?, ?, ?, ?, ?, '')
     ON CONFLICT(phone) DO UPDATE SET service = excluded.service,
       summary = excluded.summary, payload = excluded.payload,
       asked_at = excluded.asked_at, told_at = ''`,
  ).run(digits, service, summary.slice(0, 200), payload.slice(0, 500), nowIso());
}

/**
 * Who is still worth going back to, oldest first.
 *
 * Oldest first because that is the only order anybody would call fair, and
 * because the person who has been waiting longest is the one most likely to
 * have given up on us.
 */
export function waitingList(maxAgeMinutes: number, now = new Date()): WaitingCustomer[] {
  if (maxAgeMinutes <= 0) return [];
  const cutoff = new Date(now.getTime() - maxAgeMinutes * 60_000).toISOString();

  return db
    .prepare(
      `SELECT phone, service, summary, payload, asked_at AS askedAt, told_at AS toldAt
         FROM waiting_customers
        WHERE told_at = '' AND asked_at >= ?
        ORDER BY asked_at ASC`,
    )
    .all(cutoff) as unknown as WaitingCustomer[];
}

export function waitingRow(phone: string): WaitingCustomer | null {
  const row = db
    .prepare(
      `SELECT phone, service, summary, payload, asked_at AS askedAt, told_at AS toldAt
         FROM waiting_customers WHERE phone = ?`,
    )
    .get(phone.replace(/[^0-9]/g, '')) as WaitingCustomer | undefined;
  return row ?? null;
}

/** Off the list: they have answered, or been served, or said not now. */
export function clearWaiting(phone: string): void {
  db.prepare(`DELETE FROM waiting_customers WHERE phone = ?`).run(phone.replace(/[^0-9]/g, ''));
}

/**
 * Stamped before the message goes out, never after.
 *
 * A send that throws must not leave somebody eligible to be told again on
 * the next clock-on, and the one after that. The same rule the stall watch
 * and the duty check-in follow, for the same reason.
 */
export function markWaitingTold(phone: string, now = new Date()): void {
  db.prepare(`UPDATE waiting_customers SET told_at = ? WHERE phone = ?`).run(
    now.toISOString(),
    phone.replace(/[^0-9]/g, ''),
  );
}

/** Rows too old to be worth a message. Cleared rather than left to pile up. */
export function dropStaleWaiting(maxAgeMinutes: number, now = new Date()): number {
  if (maxAgeMinutes <= 0) return 0;
  const cutoff = new Date(now.getTime() - maxAgeMinutes * 60_000).toISOString();
  const before = db.prepare(`SELECT COUNT(*) AS n FROM waiting_customers`).get() as { n: number };
  db.prepare(`DELETE FROM waiting_customers WHERE asked_at < ?`).run(cutoff);
  const after = db.prepare(`SELECT COUNT(*) AS n FROM waiting_customers`).get() as { n: number };
  return before.n - after.n;
}

/** How many are waiting right now. For /health. */
export function waitingCount(maxAgeMinutes: number, now = new Date()): number {
  return waitingList(maxAgeMinutes, now).length;
}

type SendHealth = {
  failingSince: string;
  failures: number;
  lastCode: number;
  lastReason: string;
  lastFailureAt: string;
  lastAlertAt: string;
  windowStarted: string;
  windowFailures: number;
  windowSent: number;
};

function healthRow(): SendHealth {
  db.prepare(`INSERT OR IGNORE INTO delivery_health (id) VALUES (1)`).run();
  return db
    .prepare(
      `SELECT failing_since AS failingSince, failures, last_code AS lastCode,
              last_reason AS lastReason, last_failure_at AS lastFailureAt,
              last_alert_at AS lastAlertAt, window_started AS windowStarted,
              window_failures AS windowFailures, window_sent AS windowSent
         FROM delivery_health WHERE id = 1`,
    )
    .get() as unknown as SendHealth;
}

/** What /health reads, and what the watcher decides from. */
/**
 * Remembers that this street turned out to be in this village.
 *
 * Called when a delivery is DONE rather than when it is placed: a placed
 * order is somebody's intention, and a delivered one is a fact that an
 * associate proved by arriving.
 */
/**
 * How many places a street name may mean before the shop stops offering a
 * list and simply asks.
 *
 * Six, because the data has a clean gap there: 516 names mean one place,
 * 127 mean two, 34 mean three, 13 mean four, 7 mean six — and then nothing
 * until eight, where the corridor roads and the numbered streets begin.
 */
const TOO_MANY_PLACES = 6;

/**
 * A street the shop was asked about and could not place.
 *
 * Recorded rather than merely answered, because the misses ARE the
 * worklist: they are the streets customers actually ask for, which is a
 * better guide to what is missing than any guess at coverage. Garnet
 * Street would have been at the top of it.
 */
export function noteStreetMiss(written: string, now = new Date()): void {
  const key = streetKey(written);
  if (!key) return;
  if (areasForStreet(written).length > 0) return;

  db.prepare(
    `INSERT INTO street_misses (street, asked, wrote, last_at) VALUES (?, 1, ?, ?)
     ON CONFLICT(street) DO UPDATE SET asked = asked + 1, wrote = excluded.wrote,
       last_at = excluded.last_at`,
  ).run(key, written.trim().slice(0, 80), now.toISOString());
}

/** The worklist, most asked for first. */
export function streetsNobodyCanPlace(limit = 20): {
  street: string;
  asked: number;
  wrote: string;
}[] {
  return db
    .prepare(
      `SELECT street, asked, wrote FROM street_misses ORDER BY asked DESC, last_at DESC LIMIT ?`,
    )
    .all(limit) as unknown as { street: string; asked: number; wrote: string }[];
}

export function rememberStreetArea(written: string, place: string, now = new Date()): void {
  const typed = streetKey(written, place);
  const village = place.trim();
  if (!typed || !village) return;

  // File it under the spelling the index already uses, when it nearly has
  // one. The map calls Garnet Street "Garnett Street", and filing the
  // customer's spelling made a second street: the new row matched exactly,
  // so it shadowed the four wards the map held under the other spelling,
  // and a street the shop half knew became a street it was confidently
  // wrong about. One street is one set of rows, whoever spelled it.
  const key = nearestKnownStreet(typed) ?? typed;

  db.prepare(
    `INSERT INTO street_areas (street, place, seen, sound, last_at) VALUES (?, ?, 1, ?, ?)
     ON CONFLICT(street, place) DO UPDATE SET seen = seen + 1, sound = excluded.sound,
       last_at = excluded.last_at`,
  ).run(key, village, soundalike(key), now.toISOString());

  // It is no longer missing, under either spelling.
  db.prepare(`DELETE FROM street_misses WHERE street = ? OR street = ?`).run(key, typed);
}

/**
 * The key the shop will actually look under.
 *
 * Exact first. Then the sound-alike form, which is how every village name
 * in this shop has been matched since the beginning — doubled letters
 * collapse, c and k are one letter — and it catches "sherriff" and "kamp"
 * for nothing. Then the near-match, a letter of slack per seven, which
 * catches "regant" for "regent".
 *
 * THAT LAST STEP IS `nearestByName` IN `street-memory.ts` and no longer
 * lives here. It moved because the street IMPORTER has to ask the same
 * question of the map's `addr:street` tags, which are free text somebody
 * typed and hold three real streets spelled wrong. It could not call this
 * function — the table below is filled at boot from the file the importer is
 * in the middle of writing — so the decision went somewhere both can reach
 * and the exact and sound-alike hits, which are indexed lookups and nothing
 * more, stayed here. The guards that hold it down, and what they are
 * measured against, are written out there.
 */

/**
 * The book's key for a written address, or null when it holds none.
 *
 * `streetPhrasesIn` says which phrases to try and in what order; this asks
 * the book for each in turn and stops at the first it knows. Separate from
 * `nearestKnownStreet`, which answers about ONE phrase and is also the
 * street-memory writer's matcher — that one must keep taking a key and
 * nothing else.
 */
function findKnownStreet(written: string): string | null {
  for (const phrase of streetPhrasesIn(written)) {
    const typed = streetKey(phrase);
    if (!typed) continue;
    const key = nearestKnownStreet(typed);
    if (key) return key;
  }
  return null;
}

function nearestKnownStreet(key: string): string | null {
  const exact = db
    .prepare(`SELECT 1 FROM street_areas WHERE street = ? LIMIT 1`)
    .get(key) as unknown;
  if (exact) return key;

  const sound = soundalike(key);
  const bySound = db
    .prepare(`SELECT street FROM street_areas WHERE sound = ? LIMIT 1`)
    .get(sound) as { street: string } | undefined;
  if (bySound) return bySound.street;

  // The same-kind prefilter stays SQL, because that is what an index is for:
  // `% street` is a handful of rows out of thousands. `nearestByName` filters
  // again and finds nothing left to drop, which is the cost of having the
  // rule state its own precondition rather than trust a caller.
  const tail = key.split(' ').pop() ?? '';
  const sameKind = db
    .prepare(`SELECT DISTINCT street FROM street_areas WHERE street LIKE ?`)
    .all(`% ${tail}`) as unknown as { street: string }[];

  return nearestByName(key, sameKind.map((r) => r.street));
}

/**
 * The spelling the index holds, for a name that was typed some other way.
 *
 * Worth saying out loud when it differs: somebody who asks about "garnet
 * st" and is answered about "Garnett Street" has learned what the map
 * calls it, which is the spelling the rest of the shop will show them.
 */
/**
 * Every street name the base holds, for checks that must sweep the lot.
 *
 * A guess about what a street looks like is only worth what it does to the
 * streets that exist, so the suite asks all of them rather than the handful
 * somebody thought of.
 */
export function everyStreetName(): string[] {
  return (
    db.prepare(`SELECT DISTINCT street FROM street_areas WHERE street <> ''`).all() as {
      street: string;
    }[]
  ).map((r) => r.street);
}

export function streetAsFiled(written: string): string | null {
  const typed = streetKey(written);
  if (!typed) return null;
  return nearestKnownStreet(typed);
}

/**
 * Where this street has turned out to be before, most often first.
 *
 * Empty when the shop has never delivered to it, which is the ordinary
 * answer for a long while after this is switched on.
 */
/**
 * The street somebody named WITHOUT its street-word, if exactly one fits.
 *
 * Nobody says "Brickdam Street". They say **Brickdam** — and `streetKey`
 * requires a street-type word as a word of its own, so `\bdam\b` cannot see
 * one inside "brickdam" and the bare name reached nothing at all. The same
 * goes for "regent", "lombard", "hadfield": the way people actually write a
 * street they know.
 *
 * EXACTLY ONE, and the remainder must be a single street-word. "10th" opens
 * onto both `10th avenue` and `10th street` and is no answer; "main" would
 * open onto `main street` and `main street path`, except the second leaves
 * two words over and is not a bare form of anything.
 *
 * Returns the full key as the book files it, so everything downstream — the
 * ward lookup, the too-many-places rule, the spelling read back to the
 * customer — carries on exactly as if the street-word had been typed.
 */
export function streetFromBareName(bare: string): string | null {
  const fits = streetsFromBareName(bare);
  return fits.length === 1 ? fits[0]! : null;
}

/**
 * EVERY street a bare name could be, best-known first.
 *
 * The sibling of `streetFromBareName`, which answers only when exactly one
 * street fits and otherwise refuses. Refusing was the whole of the fault:
 * the book holds `regent road` AND `regent street`, so a passenger who wrote
 * **regent** — a main Georgetown shopping street — was told the shop had
 * never heard of it. Reported as such: "regent, main, 10th reach nothing".
 *
 * There are 82 names like it out of the 950 the book can be asked for bare,
 * and offering both beats refusing both. They are nearly all a street and a
 * road of the same name: 72 open onto two, 7 onto three, 3 onto four.
 *
 * ORDER, best-known first, because the first one offered is the one most
 * people mean:
 *   1. deliveries, because a count is proof and nothing else here is;
 *   2. then how many wards the book holds the street in — `regent street`
 *      stands in Lacytown, Stabroek and Bourda while `regent road` stands in
 *      Bourda alone, and the one the map recorded in more places is the one
 *      with more of it to record. `main street` 10 wards against `main road`
 *      2; `church street` 14 against `church road` 1;
 *   3. then the name, so the answer never changes between two calls.
 *
 * This decides nothing. It reports what the book holds so the question can
 * be asked, and the question IS worth asking here even when every candidate
 * costs the same, because Regent Street and Regent Road are not the same
 * street and the chauffeur is the one who has to find it.
 */
export function streetsFromBareName(bare: string): string[] {
  const said = String(bare ?? '')
    .toLowerCase()
    .replace(/[.,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Four characters is the same floor streetKey uses, and a bare name has
  // to be long enough that it is not matching half the index by accident.
  if (said.length < 4) return [];

  // LIKE reads `%` and `_` as wildcards, and this string came from whatever
  // a customer typed. Escaped, so "a%" asks about "a%" and not about every
  // street beginning with a.
  const escaped = said.replace(/[\\%_]/g, (c) => '\\' + c);

  const rows = db
    .prepare(
      `SELECT street, SUM(seen) AS seen, COUNT(*) AS wards FROM street_areas
        WHERE street = ? OR street LIKE ? ESCAPE '\\'
        GROUP BY street ORDER BY seen DESC, wards DESC, street ASC`,
    )
    .all(said, escaped + ' %') as unknown as { street: string }[];

  return rows
    .filter((r) => {
      const rest = r.street.slice(said.length).trim();
      // A single street-word and nothing else. The same vocabulary streetKey
      // tests for, because a rule about what names a street is not a rule to
      // have two of — and this line USED to be the second copy of it, saying
      // so while being six words out of date. `isStreetTypeWord` is now the
      // one list, and the 29 streets filed under square, field, close,
      // terrace, oval and court became reachable by their bare names.
      return rest !== '' && !rest.includes(' ') && isStreetTypeWord(rest);
    })
    .map((r) => r.street);
}

/**
 * Every ward the book has for a street, with nothing held back.
 *
 * `areasForStreet` deliberately returns NOTHING once a street stands in more
 * than six wards, because offering three of twenty-eight is a guess dressed
 * as a question. That is right when the answer is going to be put to a
 * customer — and wrong when the caller only wants to know whether the choice
 * matters. Hadfield Street is in seven Georgetown wards and every one of them
 * is $500, so there is nothing to ask about and no list to show.
 *
 * Use this to decide; use `areasForStreet` to offer.
 */
export function everyWardForStreet(written: string): string[] {
  const typed = streetKey(written);
  if (!typed) return [];
  const key = nearestKnownStreet(typed);
  if (!key) return [];
  return (
    db
      .prepare(
        `SELECT place FROM street_areas WHERE street = ? ORDER BY seen DESC, km ASC, last_at DESC`,
      )
      .all(key) as unknown as { place: string }[]
  ).map((r) => r.place);
}

export function areasForStreet(written: string): { place: string; seen: number }[] {
  // A WRITTEN ADDRESS, not just a street name.
  //
  // This took `streetKey` of the whole phrase and asked the book once. That
  // works for "garnet street" and for "45 garnet street", because streetKey
  // strips a leading number — and fails for every address anybody actually
  // writes, because `nearestKnownStreet` matches on the LAST word and the last
  // word is the ward: "45 Sheriff Street, Campbellville" asked the book for
  // streets ending in "campbellville". Measured over the whole book, 0 of
  // 1,183 for every shape with anything after the street name; the table is in
  // `streetPhrasesIn`, which decides what to try and why.
  //
  // The first phrase that the book knows wins, and the whole string goes
  // first, so a street the map spells with its ward attached still answers to
  // its own spelling.
  const key = findKnownStreet(written);
  if (!key) return [];

  // Delivered-to first, and among the map's own guesses the nearest one.
  const all = db
    .prepare(
      `SELECT place, seen FROM street_areas WHERE street = ?
        ORDER BY seen DESC, km ASC, last_at DESC`,
    )
    .all(key) as unknown as { place: string; seen: number }[];

  // A name that means too many places means nothing.
  //
  // "Railway Embankment Road" is one road through 28 villages and "East
  // Bank Road" through 24: saying you are on it is closer to saying you
  // are on the coast. Three villages out of twenty-eight is a guess
  // dressed as a question, and the customer has to tap past it to reach
  // the real one. Below the line the index earns its keep — 516 of its 727
  // names mean exactly one place.
  //
  // UNLESS somebody has delivered to one. A count is proof, and once this
  // customer's First Street has been driven to in Campbellville, that is
  // worth offering however many other First Streets exist.
  // A name with few enough meanings is offered whole, proved ones first:
  // one delivery to Regent Street in Bourda does not make Lacytown and
  // Stabroek wrong, and a customer who means one of those should see it
  // rather than tap past a confident guess.
  if (all.length <= TOO_MANY_PLACES) return all;

  // Too wide to offer. Only what has been proved by a delivery survives,
  // and when nothing has, the shop asks plainly instead of guessing.
  return all.filter((a) => a.seen > 0);
}

/**
 * Reads the streets out of deliveries the shop has already made.
 *
 * Run once, when the table is empty, so switching this on does not mean
 * starting from nothing: a shop with a few hundred finished orders already
 * knows most of the streets it serves.
 */
/**
 * Reads the streets the map knows, from the CSV `npm run streets` writes.
 *
 * Put in at a count of ZERO, which is the whole point: a street somebody
 * actually delivered to has a count, and a count outranks a line from a
 * map. The two sources answer the same question with different authority,
 * and the delivery wins.
 *
 * Run on every boot rather than once. It only ever adds pairs that are not
 * there, so a refreshed CSV is picked up and nothing already learned is
 * touched.
 */
export function loadStreetsFromMap(file = './data/streets.csv'): number {
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return 0; // No map on this machine, which is a perfectly ordinary state.
  }

  const put = db.prepare(
    `INSERT INTO street_areas (street, place, seen, km, sound, last_at) VALUES (?, ?, 0, ?, ?, '')
     ON CONFLICT(street, place) DO NOTHING`,
  );

  let added = 0;
  const rows = text.split(/\r?\n/).slice(1);
  for (const line of rows) {
    const [street, place, km] = line.split(',');
    if (!street || !place) continue;
    const before = db.prepare(`SELECT COUNT(*) AS n FROM street_areas`).get() as { n: number };
    put.run(street.trim(), place.trim(), Number(km) || 0, soundalike(street.trim()));
    const after = db.prepare(`SELECT COUNT(*) AS n FROM street_areas`).get() as { n: number };
    if (after.n > before.n) added += 1;
  }

  if (added > 0) console.log(`[streets] ${added} street(s) read from the map`);
  return added;
}

/**
 * Clears the street book of villages the tariff no longer prices.
 *
 * `loadStreetsFromMap` only ever ADDS, which is right for a refreshed CSV and
 * wrong for a RENAMED place: qualifying `Providence` as `Providence East
 * Bank` left twelve streets still filed under the name that went, and the
 * regenerated CSV simply added five correct ones beside them. A street that
 * offers a village the tariff cannot price is a dead end - the shop asks
 * which area, the customer taps it, and nothing can quote.
 *
 * ONLY WHAT NOTHING PROVED. A row at `seen = 0` is a line from a map and goes
 * without ceremony. A row with a count on it is a delivery somebody actually
 * made, which outranks any map and is not this function's to throw away - it
 * is reported instead, because a real delivery to a place that stopped being
 * priced is a question for the shop, not a tidy-up.
 */
export function sweepRenamedStreets(): number {
  const dead = (
    db.prepare(`SELECT DISTINCT place FROM street_areas`).all() as { place: string }[]
  )
    .map((r) => r.place)
    .filter((place) => findZone(place).kind !== 'found');
  if (dead.length === 0) return 0;

  let swept = 0;
  const proved: string[] = [];
  for (const place of dead) {
    const kept = db
      .prepare(`SELECT COUNT(*) AS n FROM street_areas WHERE place = ? AND seen > 0`)
      .get(place) as { n: number };
    if (kept.n > 0) proved.push(`${place} (${kept.n} delivered)`);
    const gone = db
      .prepare(`DELETE FROM street_areas WHERE place = ? AND seen = 0`)
      .run(place) as { changes?: number };
    swept += Number(gone.changes ?? 0);
  }

  if (swept > 0) {
    console.log(
      `[streets] ${swept} unproved street(s) swept — their village is no longer priced: ${dead.join(', ')}`,
    );
  }
  if (proved.length > 0) {
    console.log(
      `[streets] KEPT, and somebody should look: ${proved.join('; ')} — a delivery was made there and the tariff no longer prices it`,
    );
  }
  return swept;
}

export function learnStreetsFromHistory(): number {
  const already = db.prepare(`SELECT COUNT(*) AS n FROM street_areas`).get() as { n: number };
  if (already.n > 0) return 0;

  const done = db
    .prepare(
      `SELECT address, delivery_zone AS zone FROM orders
        WHERE status = 'delivered' AND address <> '' AND delivery_zone <> ''`,
    )
    .all() as unknown as { address: string; zone: string }[];

  let learned = 0;
  for (const row of done) {
    const before = db.prepare(`SELECT COUNT(*) AS n FROM street_areas`).get() as { n: number };
    rememberStreetArea(row.address, row.zone);
    const after = db.prepare(`SELECT COUNT(*) AS n FROM street_areas`).get() as { n: number };
    if (after.n > before.n) learned += 1;
  }
  if (learned > 0) console.log(`[streets] learned ${learned} street(s) from past deliveries`);
  return learned;
}

export function sendHealth(): SendHealth {
  return healthRow();
}

const HOUR_MS = 60 * 60 * 1000;
const REPEAT_MS = HOUR_MS;
/** Enough failures, and a high enough share of them, to be worth saying. */
const RATE_FLOOR = 5;
const RATE_SHARE = 0.2;

/**
 * Records a message Meta would not deliver, and says whether to shout.
 *
 * The decision lives here rather than in the watcher because it depends on
 * what came before — the first failure of a fault, the hour since the last
 * alarm — and that is the row's business.
 */
export function noteSendFailure(
  phone: string,
  code: number,
  reason: string,
  accountLevel: boolean,
  now = new Date(),
): {
  accountLevel: boolean;
  alertNow: boolean;
  failures: number;
  failingSince: string;
  windowFailures: number;
  windowSent: number;
} {
  const was = healthRow();
  const at = now.toISOString();

  // A fresh hour for the rate, whenever the last one has run out.
  const windowAlive =
    was.windowStarted && now.getTime() - new Date(was.windowStarted).getTime() < HOUR_MS;
  const windowStarted = windowAlive ? was.windowStarted : at;
  const windowFailures = (windowAlive ? was.windowFailures : 0) + 1;
  const windowSent = windowAlive ? was.windowSent : 0;

  const failingSince = accountLevel ? was.failingSince || at : was.failingSince;
  const failures = accountLevel ? (was.failingSince ? was.failures + 1 : 1) : was.failures;

  const quiet =
    !was.lastAlertAt || now.getTime() - new Date(was.lastAlertAt).getTime() >= REPEAT_MS;
  const alertNow = accountLevel
    ? !was.failingSince || quiet
    : quiet &&
      windowFailures >= RATE_FLOOR &&
      windowFailures >= (windowFailures + windowSent) * RATE_SHARE;

  db.prepare(
    `UPDATE delivery_health
        SET failing_since = ?, failures = ?, last_code = ?, last_reason = ?,
            last_failure_at = ?, last_alert_at = ?, window_started = ?,
            window_failures = ?, window_sent = ?
      WHERE id = 1`,
  ).run(
    failingSince,
    failures,
    code,
    reason.slice(0, 300),
    at,
    alertNow ? at : was.lastAlertAt,
    windowStarted,
    windowFailures,
    windowSent,
  );

  return { accountLevel, alertNow, failures, failingSince, windowFailures, windowSent };
}

/**
 * Records one that arrived — and clears a fault, which is the only way the
 * shop ever learns it is well again.
 */
export function noteSendSuccess(now = new Date()): { since: string; failures: number } | null {
  const was = healthRow();
  const at = now.toISOString();

  const windowAlive =
    was.windowStarted && now.getTime() - new Date(was.windowStarted).getTime() < HOUR_MS;

  db.prepare(
    `UPDATE delivery_health
        SET failing_since = '', failures = 0, last_alert_at = '',
            window_started = ?, window_failures = ?, window_sent = ?
      WHERE id = 1`,
  ).run(
    windowAlive ? was.windowStarted : at,
    windowAlive ? was.windowFailures : 0,
    (windowAlive ? was.windowSent : 0) + 1,
  );

  return was.failingSince ? { since: was.failingSince, failures: was.failures } : null;
}

export function anyoneOnDuty(now = new Date()): boolean {
  return onDutyCount(now) > 0;
}

export function isOnDuty(phone: string, now = new Date()): boolean {
  if (onDutySince(phone, now) === '') return false;

  const limit = dutyLimits(now).maxPerDay;
  if (limit <= 0) return true;
  if (hoursWorkedToday(phone, now) < limit) return true;

  // Over the limit. Write down that the shift ended, rather than leaving it
  // open to be inferred again later.
  //
  // An open shift's end has to be guessed at, and the guess depends on when
  // you ask: hours that have aged out of the rolling window make the same
  // shift look longer. That is how somebody capped at 5pm was told to come
  // back at 8am the next day instead of 11pm the same night. Recording the
  // moment makes it a fact, and facts do not move.
  closeShiftAtCap(phone, now);
  return false;
}

/** Closes a running shift at the moment the day's limit stopped it. */
function closeShiftAtCap(phone: string, now: Date): void {
  const digits = phone.replace(/[^0-9]/g, '');
  const open = db
    .prepare(`SELECT id, started_at AS startedAt FROM associate_shifts WHERE phone = ? AND ended_at = '' LIMIT 1`)
    .get(digits) as { id: number; startedAt: string } | undefined;
  if (!open) return;

  const ends = effectiveShifts(digits, now).at(-1)?.to ?? now.getTime();
  db.prepare(`UPDATE associate_shifts SET ended_at = ? WHERE id = ?`).run(
    new Date(Math.min(ends, now.getTime())).toISOString(),
    open.id,
  );
  // And off duty, so the two never disagree.
  db.prepare(`UPDATE associates SET on_duty_at = '', updated_at = ? WHERE phone = ?`).run(
    nowIso(),
    digits,
  );
}

export function getAssociate(phone: string): Associate | null {
  const row = db
    .prepare(`SELECT phone, name, vehicle, active, base_place AS basePlace FROM associates WHERE phone = ?`)
    .get(phone.replace(/[^0-9]/g, '')) as Associate | undefined;
  return row ?? null;
}

export function listAssociates(): Associate[] {
  return db
    .prepare(
      `SELECT phone, name, vehicle, active, base_place AS basePlace
         FROM associates ORDER BY name ASC`,
    )
    .all() as unknown as Associate[];
}

/**
 * Records where an associate works from.
 *
 * The place as the tariff spells it, so the coverage report and the tariff are
 * reading the same word. Passing '' clears it, which is how somebody moves
 * back to working out of town.
 */
export function setAssociateBase(phone: string, place: string): void {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return;
  db.prepare(`UPDATE associates SET base_place = ?, updated_at = ? WHERE phone = ?`).run(
    place.trim().slice(0, 60),
    nowIso(),
    digits,
  );
}

/**
 * Who can be offered a job: every active associate, by number.
 *
 * The one list dispatch works from. It used to be the DRIVER_NUMBERS
 * environment variable, which meant the directory a shop could actually edit -
 * names, vehicles, who is still working here - had no bearing on who got sent
 * anything. DRIVER_NUMBERS now seeds this table at boot and does nothing else.
 *
 * `active = 0` is how somebody stops being offered work without their history,
 * their cash or their name being deleted, so it is the whole filter.
 */
export function associateNumbers(): string[] {
  return (
    db.prepare(`SELECT phone FROM associates WHERE active = 1 ORDER BY phone ASC`).all() as
      unknown as { phone: string }[]
  ).map((a) => a.phone);
}

/**
 * Active associates the shop has never heard from.
 *
 * A number nobody has ever messaged the shop from is a number nothing can be
 * sent to. WhatsApp only carries a free-form message within 24 hours of that
 * number's last message IN, so an associate who has never said anything -
 * because their number is wrong, or because they have never opened the chat -
 * cannot be given a job card, and the shop finds out by watching food go cold.
 *
 * Checked at boot and printed by name, because the fix is thirty seconds of
 * someone sending the word `on` and the alternative is a week of silence.
 */
export function associatesNeverSeen(): { phone: string; name: string }[] {
  return db
    .prepare(
      `SELECT a.phone AS phone, a.name AS name
         FROM associates a
        WHERE a.active = 1
          AND NOT EXISTS (
            SELECT 1 FROM message_log m WHERE m.phone = a.phone AND m.direction = 'in'
          )
        ORDER BY a.phone ASC`,
    )
    .all() as unknown as { phone: string; name: string }[];
}

/** Whether this number is an associate who may be sent work. */
export function isActiveAssociate(phone: string): boolean {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return false;
  return (
    db.prepare(`SELECT 1 FROM associates WHERE phone = ? AND active = 1`).get(digits) !== undefined
  );
}

export function upsertAssociate(a: {
  phone: string;
  name: string;
  vehicle?: string;
  active?: boolean;
  base?: string;
}): void {
  db.prepare(
    `INSERT INTO associates (phone, name, vehicle, active, base, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET
       name = excluded.name,
       vehicle = excluded.vehicle,
       active = excluded.active,
       base = excluded.base,
       updated_at = excluded.updated_at`,
  ).run(
    a.phone.replace(/[^0-9]/g, ''),
    a.name.trim(),
    (a.vehicle ?? '').trim(),
    a.active === false ? 0 : 1,
    (a.base ?? '').trim(),
    nowIso(),
  );
}

/**
 * The base an associate works from, as it was written down.
 *
 * Returned as the words, not as a zone: `nearby.ts` runs it through the
 * tariff itself, so a base can be any address the shop can price and nothing
 * here has to know what a zone is.
 */
export function associateBase(phone: string): string {
  const row = db
    .prepare(`SELECT base FROM associates WHERE phone = ?`)
    .get(phone.replace(/[^0-9]/g, '')) as { base?: string } | undefined;
  return (row?.base ?? '').trim();
}

/** Every base in use and how many associates work from it, for /health. */
export function basesInUse(): { base: string; associates: number }[] {
  return (
    db
      .prepare(
        `SELECT base, COUNT(*) AS n FROM associates
          WHERE active = 1 AND base <> ''
          GROUP BY base ORDER BY n DESC, base ASC`,
      )
      .all() as { base: string; n: number }[]
  ).map((r) => ({ base: r.base, associates: r.n }));
}

/**
 * Records who took an order, by name and vehicle as well as number.
 *
 * Copied onto the order rather than looked up when somebody reads it later.
 * An associate who changes vehicle next month must not rewrite which van
 * carried an order last week, and one who leaves must not erase themselves
 * from the orders they delivered.
 *
 * A number with no directory entry still records the number. Knowing a little
 * is better than losing the one fact there was.
 */
export function assignDriver(orderNo: string, driverPhone: string): void {
  const phone = driverPhone.replace(/[^0-9]/g, '');
  const who = getAssociate(phone);
  db.prepare(
    `UPDATE orders SET driver_phone = ?, driver_name = ?, driver_vehicle = ?, updated_at = ?
      WHERE order_no = ?`,
  ).run(phone, who?.name ?? '', who?.vehicle ?? '', nowIso(), orderNo);
}

/**
 * How many orders sit in each status.
 *
 * Operational, not analytical: when somebody reports that a ticket never
 * arrived, the first question is whether an order was ever placed, and nothing
 * else in /health could answer it.
 */
export function orderCounts(): Record<string, number> {
  const rows = db
    .prepare(`SELECT status, COUNT(*) AS n FROM orders GROUP BY status`)
    .all() as unknown as { status: string; n: number }[];

  const counts: Record<string, number> = {};
  let total = 0;
  for (const row of rows) {
    counts[row.status] = row.n;
    total += row.n;
  }
  return { total, ...counts };
}

/* --------------------------------------------------- associate locations */

export type AssociateLocation = {
  latitude: number;
  longitude: number;
  label: string;
  /** 'shared' when they sent a pin, 'delivery' when inferred from a drop-off. */
  source: string;
  updatedAt: string;
};

export function saveAssociateLocation(
  phone: string,
  at: { latitude: number; longitude: number; label?: string },
  source: 'shared' | 'delivery',
): void {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return;
  db.prepare(
    `INSERT INTO associate_locations (phone, latitude, longitude, label, source, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET
       latitude = excluded.latitude, longitude = excluded.longitude,
       label = excluded.label, source = excluded.source,
       updated_at = excluded.updated_at`,
  ).run(digits, at.latitude, at.longitude, at.label ?? '', source, nowIso());
}

export function getAssociateLocation(phone: string): AssociateLocation | null {
  const row = db
    .prepare(`SELECT * FROM associate_locations WHERE phone = ?`)
    .get(phone.replace(/[^0-9]/g, '')) as
    | { latitude: number; longitude: number; label: string; source: string; updated_at: string }
    | undefined;
  if (!row) return null;
  return {
    latitude: row.latitude,
    longitude: row.longitude,
    label: row.label,
    source: row.source,
    updatedAt: row.updated_at,
  };
}

/**
 * Deliveries an associate is currently holding.
 *
 * "Holding" means collected but not yet delivered — the window in which they
 * are physically carrying somebody's dinner. An order merely offered to them
 * does not count: it is not theirs until they collect it.
 */
export function activeJobsFor(associatePhone: string): OrderRecord[] {
  const digits = associatePhone.replace(/[^0-9]/g, '');
  if (!digits) return [];
  const rows = db
    .prepare(
      `SELECT * FROM orders WHERE driver_phone = ? AND status = 'on_the_way' ORDER BY id ASC`,
    )
    .all(digits) as unknown as Parameters<typeof hydrateOrder>[0][];
  return rows.map(hydrateOrder);
}

/**
 * Everything assigned to this associate that is not finished with, oldest first.
 *
 * Wider than `activeJobsFor` on purpose, and the two must not be merged.
 * That one answers "how loaded are they?", which decides who gets offered
 * the next job, and it counts only what is out on the road — a job accepted
 * but still sitting on a kitchen counter is not yet a trip. This one answers
 * "what is in their hands?", which includes the one they have accepted and
 * are walking to collect, because that is the job they are about to be
 * standing outside the door of.
 */
export function openJobsFor(associatePhone: string): OrderRecord[] {
  const digits = associatePhone.replace(/[^0-9]/g, '');
  if (!digits) return [];
  const rows = db
    .prepare(
      `SELECT * FROM orders
        WHERE driver_phone = ?
          AND status NOT IN ('delivered','cancelled','returned')
        ORDER BY id ASC`,
    )
    .all(digits) as unknown as Parameters<typeof hydrateOrder>[0][];
  return rows.map(hydrateOrder);
}

/** Orders cooked and waiting for a delivery associate, oldest first — food goes cold. */
export function ordersAwaitingPickup(limit = 10): OrderRecord[] {
  const rows = db
    .prepare(
      // Food waits at `ready`; a parcel or a taxi waits at `pending`, because
      // both are accepted by an associate rather than cooked by a kitchen and
      // never pass through `ready` at all. Left out, a parcel booked while
      // everybody was carrying something was never re-offered and simply sat
      // there - the same way food did before anything re-offered it, and the
      // same way a taxi did until a taxi could wait here too. A passenger
      // nobody was free to collect is the worst of the three to leave: they
      // are standing in the road.
      `SELECT * FROM orders
        WHERE status = 'ready'
           OR (kind IN ('parcel','taxi') AND status = 'pending' AND driver_phone = '')
        ORDER BY id ASC LIMIT ?`,
    )
    .all(limit) as unknown as Parameters<typeof hydrateOrder>[0][];
  return rows.map(hydrateOrder);
}

export function setCancelReason(
  orderNo: string,
  reason: string,
  by: 'outlet' | 'staff' | 'customer',
): void {
  db.prepare(`UPDATE orders SET cancel_reason = ?, cancelled_by = ? WHERE order_no = ?`).run(
    reason.slice(0, 200),
    by,
    orderNo,
  );
}

/**
 * Notes that the food left the kitchen, and when.
 *
 * Written once and never overwritten: the first handover is the one that
 * answers how long the food waited, and a second tap on an old message must
 * not move it later. Returns the time that stands, whether it was just set or
 * was already there.
 */
/**
 * Stamps a moment on an order, once.
 *
 * Never overwritten, because the question these answer is how long something
 * took - and a second tap on an old message would quietly make every number
 * derived from it wrong, in the flattering direction.
 */
function stampOnce(orderNo: string, column: 'ready_at' | 'uplifted_at'): void {
  db.prepare(
    `UPDATE orders SET ${column} = ? WHERE order_no = ? AND ${column} = ''`,
  ).run(nowIso(), orderNo);
}

export function markReadyAt(orderNo: string): void {
  stampOnce(orderNo, 'ready_at');
}

/** Who took it from the pickup, written once, at the moment they did. */
export function markUpliftedBy(orderNo: string, phone: string): void {
  db.prepare(`UPDATE orders SET uplifted_by = ? WHERE order_no = ? AND uplifted_by = ''`).run(
    phone.replace(/[^0-9]/g, ''),
    orderNo,
  );
}

/** Who took it from the pickup, or empty on anything not yet uplifted. */
export function upliftedBy(orderNo: string): string {
  const row = db
    .prepare(`SELECT uplifted_by AS phone FROM orders WHERE order_no = ?`)
    .get(orderNo) as { phone: string } | undefined;
  return row?.phone ?? '';
}

export function markUpliftedAt(orderNo: string): void {
  stampOnce(orderNo, 'uplifted_at');
}

/**
 * Earlier orders of this kitchen's that are prepared and still on the counter.
 *
 * Ready, and not yet uplifted. Orders still being prepared are not counted -
 * nothing is going cold that has not been made - and neither are ones already
 * gone, whether the kitchen reported the uplift or an associate did, since
 * taking an order moves it past 'ready' on its own.
 *
 * Ordered by when the customer placed it, because that is the queue the
 * customer experiences and an order that jumped it is the thing worth seeing.
 */
export function earlierStillWaiting(outletId: number, before: string): OrderRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM orders
        WHERE outlet_id = ? AND status = 'ready' AND handed_over_at = '' AND created_at < ?
        ORDER BY created_at ASC`,
    )
    .all(outletId, before) as unknown as Parameters<typeof hydrateOrder>[0][];
  return rows.map(hydrateOrder);
}

export function markHandedOver(orderNo: string): string {
  const existing = db
    .prepare(`SELECT handed_over_at AS at FROM orders WHERE order_no = ?`)
    .get(orderNo) as { at: string } | undefined;
  if (existing?.at) return existing.at;

  const now = nowIso();
  db.prepare(`UPDATE orders SET handed_over_at = ? WHERE order_no = ?`).run(now, orderNo);
  return now;
}

/**
 * Puts a dead order's goods back on the shelf.
 *
 * Stock only ever went down. It was taken at checkout and nothing anywhere
 * added it back, so every cancelled order and every parcel that came home
 * removed stock the shop still had - silently, and compounding, until items
 * read as sold out while sitting on the shelf. The catalogue drifted further
 * from the room it describes with every week of trading.
 *
 * Idempotent through a flag on the order rather than through the status,
 * because an order can arrive at cancelled twice - a retried webhook, a
 * second tap of a button that never greys out - and the second arrival must
 * not put the same four bottles of milk back a second time.
 *
 * Matched on SKU, which is what the order line carries. A product deleted
 * from the catalogue since simply finds nothing to credit, which is right:
 * there is no shelf to put it back on.
 */
export function returnStock(orderNo: string): number {
  const order = db
    .prepare(`SELECT id, stock_returned AS returned FROM orders WHERE order_no = ?`)
    .get(orderNo) as { id: number; returned: number } | undefined;
  if (!order || order.returned) return 0;

  const lines = db
    .prepare(`SELECT sku, qty FROM order_items WHERE order_id = ?`)
    .all(order.id) as unknown as { sku: string; qty: number }[];

  const credit = db.prepare(
    `UPDATE products SET stock = stock + ?, updated_at = ?
      WHERE sku = ? COLLATE NOCASE AND track_stock = 1`,
  );

  let put = 0;
  db.exec('BEGIN');
  try {
    for (const line of lines) put += Number(credit.run(line.qty, nowIso(), line.sku).changes);
    db.prepare(`UPDATE orders SET stock_returned = 1 WHERE id = ?`).run(order.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (put > 0) {
    invalidateSearchIndex();
    console.log(`[stock] ${orderNo} ${status(orderNo)} — ${put} line(s) back on the shelf`);
  }
  return put;
}

/** Just the status, for a log line that should not hydrate a whole order. */
function status(orderNo: string): string {
  return (
    (db.prepare(`SELECT status FROM orders WHERE order_no = ?`).get(orderNo) as
      | { status: string }
      | undefined)?.status ?? 'gone'
  );
}

export function setOrderStatus(orderNo: string, status: OrderStatus): void {
  // A delivery that is DONE has proved where its street is. Learned here
  // because every road to "delivered" passes through this one function.
  if (status === 'delivered') {
    const done = findOrder(orderNo);
    if (done && done.kind !== 'taxi' && done.address && done.deliveryZone) {
      rememberStreetArea(done.address, done.deliveryZone);
    }
  }

  // A trip that has ended is no longer a car coming free somewhere: the car
  // is already there, or it never went. Cleared on every ending, because a
  // stale row sends a passenger to a kerb to meet nobody.
  if (status === 'delivered' || status === 'cancelled' || status === 'returned') {
    clearCarGoingOut(orderNo);
  }

  // The stall stamp is cleared with every move, so each stage gets its own
  // alarm. An order warned about while waiting for a delivery associate must be able to
  // raise a second warning if the delivery then drags.
  //
  // A cancellation reason is cleared on any move that is not a cancellation.
  // A reason is only ever written, so one set during a cancellation that was
  // then abandoned used to stay on the order through to delivery — leaving a
  // row that reads as both delivered and cancelled, which is unreadable in an
  // archive six months later.
  const keepReason = status === 'cancelled';
  const now = nowIso();
  // The delivery stamp is written here rather than by a caller, unlike the
  // ready and uplift stamps. Cash is counted from it, and a stamp a handler
  // has to remember to write is a stamp some future handler will not - which
  // would not break anything visible, it would just quietly leave money out
  // of the day's total.
  const delivering = status === 'delivered';
  db.prepare(
    `UPDATE orders
        SET status = ?,
            updated_at = ?,
            stall_alerted_at = NULL,
            delivered_at = CASE WHEN ? AND delivered_at = '' THEN ? ELSE delivered_at END,
            cancel_reason = CASE WHEN ? THEN cancel_reason ELSE '' END,
            cancelled_by = CASE WHEN ? THEN cancelled_by ELSE '' END
      WHERE order_no = ?`,
  ).run(
    status,
    now,
    delivering ? 1 : 0,
    now,
    keepReason ? 1 : 0,
    keepReason ? 1 : 0,
    orderNo,
  );

  // An order that ends without being handed over leaves goods the shop still
  // owns. Done here rather than in each caller: there are three ways to
  // cancel an order and one of them would have been forgotten.
  if (status === 'cancelled' || status === 'returned') returnStock(orderNo);

  // Points follow the goods, for the same reason and in the same place.
  //
  // Earned when it is handed over, never when it is ordered: a scheme that
  // pays before the shopping arrives pays for orders that did not happen.
  // And a reward spent on an order that then came back has to go back to the
  // customer, or they have paid five hundred dollars for nothing.
  if (status === 'delivered') {
    awardPoints(orderNo);
    // Beside the order's own points rather than inside them, so the message
    // that goes out can name the gift separately. Folded into the earned
    // figure it would read as a generous delivery and the welcome would
    // never be mentioned at all.
    awardWelcomePoints(orderNo, config.store.welcomePoints);
  }
  if (status === 'cancelled' || status === 'returned') refundPoints(orderNo);

  // THREE IN A ROW NEVER DELIVERED, and the number is stopped and listed.
  //
  // Here because every road to an ending passes through this one function -
  // the same reason the street-learning and the points sit here. A rule put in
  // the three callers that cancel an order would have been forgotten in the
  // fourth, and the fourth is the one somebody would find.
  if (status === 'cancelled' || status === 'returned') {
    const who = findOrder(orderNo)?.phone ?? '';
    if (who) blockIfRunIsUp(who);
  }
}

/* ------------------------------------------------- an associate's number */

/**
 * An associate by name, from the table rather than from the configured list.
 *
 * The two disagree for a while after somebody changes number: the record moves
 * at once, the ASSOCIATES variable when a person gets to it. Looking only at
 * the configured list made the one who had just moved unfindable by name,
 * which is precisely when a dispatcher is most likely to be looking for them.
 */
export function findAssociateByName(name: string): Associate | null {
  const needle = name.trim().toLowerCase();
  if (needle.length < 2) return null;
  const rows = db
    .prepare(`SELECT phone, name, vehicle, active, base_place AS basePlace FROM associates WHERE active = 1`)
    .all() as unknown as Associate[];
  return rows.find((a) => a.name.toLowerCase().includes(needle)) ?? null;
}

export type NumberMove =
  | { moved: false; reason: string }
  | {
      moved: true;
      name: string;
      from: string;
      to: string;
      shifts: number;
      deliveries: number;
      takings: number;
    };

/**
 * Moves an associate from one telephone number to another.
 *
 * A number is how somebody proves it is them - they can only write from their
 * own handset - but it is a poor way of saying who they ARE, because it
 * changes. When it did, the associate became a new person: hours from zero, so
 * the daily cap started again mid-day; takings split across two rows with the
 * same name on both and no way to tell why; past deliveries still pointing at
 * a number they no longer hold.
 *
 * So the records move with the person. Everything that says "this is theirs" -
 * the shifts, the last known position, the deliveries and the money - is
 * repointed in one transaction.
 *
 * The event trail is deliberately left alone. It is append-only and already
 * records the name as it was at the time, so it still reads correctly without
 * rewriting what happened. A history you can edit is not one.
 */
export function moveAssociateNumber(fromRaw: string, toRaw: string): NumberMove {
  const from = fromRaw.replace(/[^0-9]/g, '');
  const to = toRaw.replace(/[^0-9]/g, '');

  if (!from || !to) return { moved: false, reason: 'Two numbers are needed: the old one and the new one.' };
  if (from === to) return { moved: false, reason: 'Those are the same number.' };
  if (to.length < 7) return { moved: false, reason: 'That does not look like a usable telephone number.' };

  const who = getAssociate(from);
  if (!who) return { moved: false, reason: `No delivery associate on +${from}.` };

  const taken = getAssociate(to);
  if (taken) {
    return {
      moved: false,
      reason: `+${to} already belongs to ${taken.name || 'another delivery associate'}. Two people cannot share a number.`,
    };
  }

  // Counted before anything moves, so the report is of what was actually
  // carried across rather than of whatever is there afterwards.
  const since = startOfStoreDay();
  const before = cashCollected(from, since);
  const shifts = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM associate_shifts WHERE phone = ?`)
      .get(from) as { n: number }
  ).n;
  const deliveries = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM orders WHERE driver_phone = ? OR uplifted_by = ?`)
      .get(from, from) as { n: number }
  ).n;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO associates (phone, name, vehicle, active, on_duty_at, updated_at)
       SELECT ?, name, vehicle, active, on_duty_at, ? FROM associates WHERE phone = ?`,
    ).run(to, nowIso(), from);
    db.prepare(`DELETE FROM associates WHERE phone = ?`).run(from);
    db.prepare(`UPDATE associate_shifts SET phone = ? WHERE phone = ?`).run(to, from);
    db.prepare(`DELETE FROM associate_locations WHERE phone = ?`).run(to);
    db.prepare(`UPDATE associate_locations SET phone = ? WHERE phone = ?`).run(to, from);
    db.prepare(`UPDATE orders SET driver_phone = ? WHERE driver_phone = ?`).run(to, from);
    db.prepare(`UPDATE orders SET uplifted_by = ? WHERE uplifted_by = ?`).run(to, from);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    moved: true,
    name: who.name,
    from,
    to,
    shifts,
    deliveries,
    takings: before.total,
  };
}

/* ------------------------------------------------------------------- cash */

/**
 * How far ahead of UTC a zone is at a given instant, in milliseconds.
 *
 * Read out of the zone's own formatted parts. The tempting one-liner -
 * `new Date(d.toLocaleString('en-US', { timeZone }))` - reparses a formatted
 * string in the *server's* timezone, so it only gives the right answer when the
 * server happens to be somewhere else. On a server already set to Guyana time
 * it returns a zero offset and the day starts at 20:00 the evening before.
 */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);

  const at: Record<string, number> = {};
  for (const part of parts) if (part.type !== 'literal') at[part.type] = Number(part.value);

  const asIfUtc = Date.UTC(
    at.year ?? 1970,
    (at.month ?? 1) - 1,
    at.day ?? 1,
    at.hour ?? 0,
    at.minute ?? 0,
    at.second ?? 0,
  );
  return asIfUtc - instant.getTime();
}

/**
 * Midnight in the store's own timezone, as an instant.
 *
 * The shop trades around the clock, so there is no natural gap to count a day
 * from - but money still has to be reconciled against something, and the day
 * staff recognise is the day on their own clock, not UTC's.
 */
export function startOfStoreDay(now = new Date()): Date {
  const tz = config.store.timezone;
  // en-CA gives YYYY-MM-DD, the one locale format that parses back predictably.
  const day = now.toLocaleDateString('en-CA', { timeZone: tz });
  const naive = new Date(`${day}T00:00:00Z`).getTime();

  // One correction, then a second against the corrected instant. The second
  // matters only on a daylight-saving boundary, where the offset at midnight
  // differs from the offset now - Guyana has none, but the next shop might,
  // and a day that starts an hour out is a day of cash counted into the wrong
  // one.
  let guess = naive - zoneOffsetMs(new Date(naive), tz);
  guess = naive - zoneOffsetMs(new Date(guess), tz);
  return new Date(guess);
}

export type CashTally = { orders: number; total: number };

/**
 * When the money actually changed hands.
 *
 * A food order is paid at the door, so it counts from the delivery. A parcel
 * is paid at the pickup, by the person sending it - so the fee is in the
 * associate's pocket from the moment they uplift it, and stays there whatever
 * happens next. A parcel that was carried across town and brought back was
 * still paid for; dropping it out of the day's takings would leave the figures
 * short while somebody was holding the cash.
 */
/**
 * Whose takings an order belongs to.
 *
 * Food is paid at the door, so it belongs to whoever delivered it - and if the
 * job was transferred, that is the person who finished it. A parcel was paid
 * at the pickup, so it belongs to whoever uplifted it, whatever happened to
 * the job afterwards. Old parcels with no uplifter recorded fall back to the
 * assigned associate, which is what they would have reported before.
 */
const CASH_OWNER = `
  CASE WHEN kind = 'parcel'
       THEN COALESCE(NULLIF(uplifted_by, ''), driver_phone)
       ELSE driver_phone END`;

const CASH_WINDOW = `
  payment_method LIKE 'cash%'
  AND (
    (kind != 'parcel' AND status = 'delivered' AND delivered_at >= ? AND delivered_at <= ?)
    OR
    (kind = 'parcel' AND status IN ('on_the_way', 'delivered', 'returned')
       AND uplifted_at != '' AND uplifted_at >= ? AND uplifted_at <= ?)
  )`;

/**
 * What one associate took in cash over a window.
 *
 * Delivered orders only: an order on its way is money nobody is holding yet,
 * and a cancelled one is money that never existed. Cash only, because a card
 * payment leaves nothing for anybody to hand over at the end of a shift -
 * counting it would overstate what the associate owes and the first
 * reconciliation would be a row about nothing.
 */
export function cashCollected(phone: string, from: Date, to = new Date()): CashTally {
  const digits = phone.replace(/[^0-9]/g, '');
  const row = db
    .prepare(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS total
         FROM orders
        WHERE ${CASH_OWNER} = ? AND ${CASH_WINDOW}`,
    )
    .get(
      digits,
      from.toISOString(),
      to.toISOString(),
      from.toISOString(),
      to.toISOString(),
    ) as { orders: number; total: number };
  return { orders: row.orders, total: row.total };
}

/**
 * A meal the restaurant sold and the base only carries.
 *
 * How it works in Guyana, in Patrice's words: the customer orders on the
 * telephone, the restaurant cooks it and books an agent to uplift it. The
 * agent collects the cost of the meal AND the delivery charge from the
 * customer at the door, and returns the meal money to the restaurant
 * afterwards.
 *
 * So the agent fronts nothing — no float, nothing of their own at risk — and
 * walks away from the door holding money that belongs to two different people.
 * That is what this job has to record, and it is why it is not an `ORD`:
 *
 *   subtotal      the meal. The RESTAURANT's money, collected on its behalf.
 *   delivery_fee  the base's charge, from the same flat tariff a delivery and
 *                 a taxi are priced from.
 *   total         what the customer hands over, which is both.
 *
 * `cashCollected` sums `total`, which is right — it is what the associate is
 * holding. What the BASE is owed is the delivery charge alone, and
 * `owedToOutlets` is the other half of that sum. Report one without the other
 * and the day's figures say an associate owes the shop the restaurant's money.
 *
 * A delivery code, for the same reason a parcel has one: the person at the
 * door never spoke to the base, and the code is the only proof the meal
 * reached the right hands.
 */
export function createOutletDelivery(args: {
  /** The outlet's own WhatsApp number — who booked it. */
  phone: string;
  outletId: number | null;
  outletName: string;
  pickupAddress: string;
  pickup: { latitude: number; longitude: number } | null;
  recipientName: string;
  recipientPhone: string;
  destinationAddress: string;
  destination: { latitude: number; longitude: number; label?: string } | null;
  /** What the kitchen says is in the bag, for the associate's card. */
  contents: string;
  /** The meal, in minor units. The restaurant's money. */
  meal: number;
  /** The base's delivery charge, in minor units. */
  fee: number;
  /**
   * The tariff's own name for where it is going - the band this was priced
   * in, not the written address.
   *
   * IT WAS NEVER STORED, on any telephoned-in delivery, and the hole showed
   * up in the pin: the card's check for "is this pin anywhere near the
   * village the trip was priced for" needs a village to compare against, and
   * with none it cannot fire. A customer's pin forty kilometres away was
   * printed as the door, confident and tappable, on every one of these.
   */
  zone?: string;
  prepMinutes?: number;
}): { orderNo: string; code: string } {
  db.exec('BEGIN IMMEDIATE');
  try {
    const orderNo = nextOrderNumber('uplift');
    const code = newDeliveryCode();

    db.prepare(
      `INSERT INTO orders
         (order_no, kind, phone, customer_name, address, contact_phone, delivery_note,
          latitude, longitude, location_label,
          pickup_address, pickup_lat, pickup_lng,
          outlet_id, outlet_name, prep_minutes,
          recipient_name, recipient_phone, parcel_details, delivery_code, recipient_pin,
          delivery_zone,
          subtotal, delivery_fee, total, payment_method, status, created_at,
          outlet_notified_at)
       VALUES (?, 'uplift', ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
               'cash_on_delivery', 'pending', ?, ?)`,
    ).run(
      orderNo,
      args.phone,
      // The restaurant is the sender, which is what every card calls the
      // place a job is uplifted from.
      args.outletName,
      args.destinationAddress,
      // The number that is rung at the door belongs to whoever is receiving,
      // not to the kitchen that booked it.
      args.recipientPhone,
      args.destination?.latitude ?? null,
      args.destination?.longitude ?? null,
      args.destination?.label ?? '',
      args.pickupAddress,
      args.pickup?.latitude ?? null,
      args.pickup?.longitude ?? null,
      args.outletId,
      args.outletName,
      Math.max(0, args.prepMinutes ?? 0),
      args.recipientName,
      args.recipientPhone,
      args.contents,
      code,
      args.destination ? 1 : 0,
      args.zone ?? '',
      args.meal,
      args.fee,
      args.meal + args.fee,
      nowIso(),
      // ALREADY TOLD, BY DEFINITION — the kitchen is who booked it.
      //
      // Left empty, this job sat in `ordersAwaitingTicket` and the next
      // message from the restaurant flushed a ticket at it: "Order UPL-00001
      // — please prepare. Food total $0. Tap Confirm to accept", for a meal
      // the kitchen had cooked off its own telephone call and sent an
      // associate for. The figure is $0 because an uplift has no basket:
      // nothing was ordered through this shop, which is the whole shape of
      // the job. Found by scanning a restaurant's own sticker, which is the
      // first thing that ever messaged the kitchen straight after one of
      // these was booked.
      nowIso(),
    );
    db.exec('COMMIT');
    recordEvent(
      orderNo,
      'booked',
      '',
      `${args.outletName} booked a delivery for ${args.recipientName || 'a customer'}`,
    );
    return { orderNo, code };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Of the cash an associate is holding, how much belongs to restaurants.
 *
 * The companion to `cashCollected`, which answers what they collected. On an
 * uplift the meal money is the restaurant's and only the delivery charge is
 * the base's, so a reconciliation that reads the collected figure alone tells
 * an associate they owe the shop a restaurant's takings.
 *
 * Broken out per outlet, because that is the figure somebody actually has to
 * settle: "Aagman is owed $14,500 across six jobs" is a conversation, and one
 * lumped total is not.
 */
export function owedToOutlets(
  phone: string,
  from: Date,
  to = new Date(),
): { outlet: string; orders: number; meal: number }[] {
  const digits = phone.replace(/[^0-9]/g, '');
  return db
    .prepare(
      `SELECT COALESCE(NULLIF(outlet_name, ''), 'a restaurant') AS outlet,
              COUNT(*) AS orders, COALESCE(SUM(subtotal), 0) AS meal
         FROM orders
        WHERE kind = 'uplift' AND ${CASH_OWNER} = ? AND ${CASH_WINDOW}
        GROUP BY outlet
        ORDER BY meal DESC`,
    )
    .all(
      digits,
      from.toISOString(),
      to.toISOString(),
      from.toISOString(),
      to.toISOString(),
    ) as unknown as { outlet: string; orders: number; meal: number }[];
}

export type AssociateCash = CashTally & { phone: string; name: string; vehicle: string };

/**
 * The same, for everybody who carried anything, most money first.
 *
 * Driven off the orders rather than off the associate directory: somebody who
 * has been removed from the directory may still owe for a delivery they made
 * this morning, and a reconciliation that forgets them is worse than useless.
 */
export function cashByAssociate(from: Date, to = new Date()): AssociateCash[] {
  const rows = db
    .prepare(
      `SELECT ${CASH_OWNER} AS phone, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS total
         FROM orders
        WHERE ${CASH_OWNER} != '' AND ${CASH_WINDOW}
        GROUP BY ${CASH_OWNER}
        ORDER BY total DESC`,
    )
    .all(
      from.toISOString(),
      to.toISOString(),
      from.toISOString(),
      to.toISOString(),
    ) as unknown as {
    phone: string;
    orders: number;
    total: number;
  }[];

  return rows.map((r) => {
    const who = getAssociate(r.phone);
    return {
      phone: r.phone,
      name: who?.name ?? '',
      vehicle: who?.vehicle ?? '',
      orders: r.orders,
      total: r.total,
    };
  });
}

/**
 * Delivered cash with nobody's name on it.
 *
 * An order closed by a dispatcher rather than by the associate carrying it
 * never gets a driver_phone, so it would vanish from every per-person total
 * and the day's figures would not add up to the till. Reported separately
 * rather than hidden or attributed to a guess.
 */
export function unassignedCash(from: Date, to = new Date()): CashTally {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS total
         FROM orders
        WHERE ${CASH_OWNER} = '' AND ${CASH_WINDOW}`,
    )
    .get(
      from.toISOString(),
      to.toISOString(),
      from.toISOString(),
      to.toISOString(),
    ) as { orders: number; total: number };
  return { orders: row.orders, total: row.total };
}

export type ReturnReason = 'nobody_there' | 'wrong_code';

/** Why a parcel is going back, written before the status moves. */
export function setReturnReason(orderNo: string, reason: ReturnReason): void {
  db.prepare(`UPDATE orders SET return_reason = ? WHERE order_no = ? AND return_reason = ''`).run(
    reason,
    orderNo,
  );
}

/**
 * The run of jobs on this number that were never delivered, newest first.
 *
 * STOPS AT THE LAST DELIVERED ONE. A customer with forty deliveries behind
 * them who misses one is not a prankster; the question is how many in a ROW
 * failed, so one delivered job ends the run and the number starts clean.
 *
 * WHAT ENDS A RUN, WHAT ADDS TO IT, AND WHAT IS PASSED OVER:
 *
 *     delivered                    ends it, and the count stops there
 *     returned, nobody there       adds to it
 *     cancelled BY THE CUSTOMER    adds to it
 *     cancelled by outlet or staff passed over - not the customer's doing
 *     returned on a wrong code     passed over - it may have been the wrong door
 *     still open                   passed over - it has no outcome yet
 *
 * Passed over means neither counted nor treated as a success: a kitchen that
 * sold out says nothing either way about the person who ordered.
 */
export function undeliveredRun(phone: string): { jobs: string[]; since: string } {
  // A CLEAN SLATE IS A CLEAN SLATE. Anything from before a staff member
  // cleared this number is behind them: counting it again would re-block, on
  // the next piece of bad luck, the very customer somebody had just decided
  // was not a prankster.
  const cleared =
    (
      db.prepare(`SELECT cleared_at AS at FROM customers WHERE phone = ?`).get(phone) as
        | { at: string }
        | undefined
    )?.at ?? '';

  const rows = db
    .prepare(
      `SELECT order_no AS orderNo, status, return_reason AS reason,
              cancelled_by AS by, created_at AS at
         FROM orders WHERE phone = ? AND created_at > ? ORDER BY id DESC`,
    )
    .all(phone, cleared) as
    { orderNo: string; status: string; reason: string; by: string; at: string }[];

  const jobs: string[] = [];
  let since = '';
  for (const r of rows) {
    if (r.status === 'delivered') {
      since = r.at;
      break;
    }
    const nobodyThere = r.status === 'returned' && r.reason === 'nobody_there';
    const theirOwnCancel = r.status === 'cancelled' && r.by === 'customer';
    if (nobodyThere || theirOwnCancel) jobs.push(r.orderNo);
  }
  return { jobs, since };
}

/**
 * How many jobs on this number ended with nobody at the door, ever.
 *
 * The lifetime figure, which is not what blocks anybody — that is the run
 * above — but is what staff want beside a number they are reviewing.
 */
export function noShowCount(phone: string): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM orders
        WHERE phone = ? AND status = 'returned' AND return_reason = 'nobody_there'`,
    )
    .get(phone) as { n: number } | undefined;
  return row?.n ?? 0;
}

/**
 * Whether this number belongs to the shop rather than to a customer.
 *
 * Staff, associates on the roster, the numbers in the driver list, and the
 * outlets themselves. None of them is ever blocked: the shop's own people book
 * test jobs and cancel them, and 29 of the 110 orders on the live base are
 * cancellations from the administrator's own number testing the agent. A rule
 * that locked the owner out of their own shop on the third test would be worse
 * than no rule.
 *
 * HERE rather than with the rest of the blocking policy, because
 * `setOrderStatus` has to ask it and this file is the one that file imports.
 */
export function isShopNumber(phone: string): boolean {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return false;
  return (
    config.staffNumbers.includes(digits) ||
    config.driverNumbers.includes(digits) ||
    isActiveAssociate(digits) ||
    outletByWhatsapp(digits) !== null
  );
}

/**
 * Blocks a number whose run of undelivered jobs has reached the limit.
 *
 * WRITTEN, not merely worked out. The refusal would function without this -
 * every booking counts the run for itself - but a number refused by arithmetic
 * alone appears on nobody's list, and a block nobody can see is a customer
 * lost in silence. Writing it puts the number in front of staff with the job
 * numbers beside it, which is what "listed for review" means.
 *
 * SWITCHED OFF, this writes nothing at all. A block on the list is a thing a
 * staff member then has to lift by hand, so the rule being off has to mean no
 * entry appears, not merely that nobody is turned away.
 *
 * Returns the reason written, or '' when nothing changed.
 */
export function blockIfRunIsUp(phone: string, rule: NoShowRule = config.noShow): string {
  const limit = rule.limit;
  if (!rule.blocking || limit <= 0 || !phone || isShopNumber(phone)) return '';
  if (blockReason(phone)) return '';

  const { jobs } = undeliveredRun(phone);
  if (jobs.length < limit) return '';

  const reason = `${jobs.length} in a row never delivered: ${jobs.join(', ')} — for review`;
  setBlocked(phone, reason);
  return reason;
}

/**
 * Numbers whose run of undelivered jobs has reached `limit`, worst first.
 *
 * WHAT THE RULE WOULD CATCH, asked of the books rather than of the future.
 * While the blocking is switched off this is the whole value of having counted
 * anyway: Patrice can look at the actual numbers it would have stopped, with
 * their job numbers, and decide on those rather than on the idea of them. The
 * shop's own numbers are left out, exactly as they are when it is running.
 */
export function runsAtOrOver(limit: number): { phone: string; name: string; jobs: string[] }[] {
  if (limit <= 0) return [];

  const maybe = db
    .prepare(
      `SELECT DISTINCT phone FROM orders
        WHERE (status = 'returned'  AND return_reason = 'nobody_there')
           OR (status = 'cancelled' AND cancelled_by  = 'customer')`,
    )
    .all() as { phone: string }[];

  return maybe
    .filter((m) => m.phone && !isShopNumber(m.phone))
    .map((m) => ({
      phone: m.phone,
      name:
        (db.prepare(`SELECT name FROM customers WHERE phone = ?`).get(m.phone) as
          | { name: string }
          | undefined)?.name ?? '',
      jobs: undeliveredRun(m.phone).jobs,
    }))
    .filter((r) => r.jobs.length >= limit)
    .sort((a, b) => b.jobs.length - a.jobs.length || a.phone.localeCompare(b.phone));
}

/** Every number with an empty door against it, worst first, for staff to read. */
export function worstNoShows(limit = 20): { phone: string; name: string; noShows: number }[] {
  return db
    .prepare(
      `SELECT o.phone AS phone,
              COALESCE(MAX(c.name), '') AS name,
              COUNT(*) AS noShows
         FROM orders o
         LEFT JOIN customers c ON c.phone = o.phone
        WHERE o.status = 'returned' AND o.return_reason = 'nobody_there'
        GROUP BY o.phone
        ORDER BY noShows DESC, o.phone ASC
        LIMIT ?`,
    )
    .all(limit) as { phone: string; name: string; noShows: number }[];
}

/**
 * Why staff stopped taking bookings from this number, or '' if they have not.
 *
 * A SENTENCE AND NOT A FLAG. The person who unblocks a number weeks later is
 * rarely the person who blocked it, and "blocked" on its own tells them
 * nothing they can weigh.
 */
export function blockReason(phone: string): string {
  const row = db
    .prepare(`SELECT blocked_reason AS reason FROM customers WHERE phone = ?`)
    .get(phone) as { reason: string } | undefined;
  return row?.reason ?? '';
}

/**
 * Stops the base taking bookings from a number. An empty reason lifts it.
 *
 * LIFTING IT ALSO WIPES THE SLATE, because a person deciding this number may
 * book again has decided about the jobs behind it too. Without that the next
 * failure would stop them instantly — see `cleared_at`.
 */
export function setBlocked(phone: string, reason: string): void {
  const blocking = Boolean(reason.trim());
  const at = blocking ? nowIso() : '';
  db.prepare(
    `INSERT INTO customers (phone, name, address, blocked_reason, blocked_at, cleared_at,
                            created_at, updated_at)
     VALUES (?, '', '', ?, ?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET
       blocked_reason = excluded.blocked_reason,
       blocked_at = excluded.blocked_at,
       cleared_at = CASE WHEN ? THEN customers.cleared_at ELSE excluded.cleared_at END,
       updated_at = excluded.updated_at`,
  ).run(phone, reason.trim(), at, blocking ? '' : nowIso(), nowIso(), nowIso(), blocking ? 1 : 0);
}

/** Every number staff have stopped, newest first. */
export function blockedNumbers(): { phone: string; name: string; reason: string; at: string }[] {
  return db
    .prepare(
      `SELECT phone, name, blocked_reason AS reason, blocked_at AS at
         FROM customers WHERE blocked_reason <> '' ORDER BY blocked_at DESC`,
    )
    .all() as { phone: string; name: string; reason: string; at: string }[];
}

export function returnReason(orderNo: string): string {
  const row = db
    .prepare(`SELECT return_reason AS reason FROM orders WHERE order_no = ?`)
    .get(orderNo) as { reason: string } | undefined;
  return row?.reason ?? '';
}

/* ---------------------------------------------------------------- events */

export type OrderEvent = {
  orderNo: string;
  at: string;
  event: string;
  actor: string;
  actorName: string;
  detail: string;
};

/**
 * Writes down something that happened to an order.
 *
 * Append-only, and never read back to make a decision - the order row is the
 * state, this is the history. Mixing those two is how an audit trail becomes
 * something the code depends on and therefore something somebody is tempted
 * to correct.
 *
 * The actor's name is copied in as it was at the time rather than looked up
 * later: an associate who leaves and is removed from the list still delivered
 * what they delivered.
 */
export function recordEvent(
  orderNo: string,
  event: string,
  actor = '',
  detail = '',
): void {
  const digits = actor.replace(/[^0-9]/g, '');
  const who = digits ? getAssociate(digits) : null;
  db.prepare(
    `INSERT INTO order_events (order_no, at, event, actor, actor_name, detail)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(orderNo, nowIso(), event, digits, who?.name ?? '', detail);
}

/**
 * When the order was actually handed over, from the trail.
 *
 * Read from `order_events` rather than kept on the order, because the trail
 * is the thing that cannot be overwritten: `updated_at` moves on every status
 * change, so an order touched afterwards - a correction, a note - would carry
 * a delivery time that is simply the last time anybody typed about it.
 *
 * The LAST delivered event, not the first. A returned parcel redelivered the
 * next day was delivered then, not on the attempt that came back.
 *
 * Empty when it has not been delivered, which is the caller's cue to use the
 * order's own time instead.
 */
export function deliveredAt(orderNo: string): string {
  const row = db
    .prepare(
      `SELECT at FROM order_events
        WHERE order_no = ? AND event = 'delivered' ORDER BY id DESC LIMIT 1`,
    )
    .get(orderNo) as { at: string } | undefined;
  return row?.at ?? '';
}

/** Everything that happened to one order, oldest first. */
export function orderHistory(orderNo: string): OrderEvent[] {
  return db
    .prepare(
      `SELECT order_no AS orderNo, at, event, actor, actor_name AS actorName, detail
         FROM order_events WHERE order_no = ? ORDER BY id ASC`,
    )
    .all(orderNo) as unknown as OrderEvent[];
}

/** Everything that happened to anything, oldest first. For the export. */
export function allEvents(): OrderEvent[] {
  return db
    .prepare(
      `SELECT order_no AS orderNo, at, event, actor, actor_name AS actorName, detail
         FROM order_events ORDER BY id ASC`,
    )
    .all() as unknown as OrderEvent[];
}

/* ----------------------------------------------------------------- stalls */

export type StalledOrder = {
  order: OrderRecord;
  /** How long it has sat in this status. */
  minutes: number;
};

/**
 * Orders that have stopped moving, and have not already been reported.
 *
 * Measured from `updated_at`, which every status change writes — except for a
 * brand new order, where nothing has moved yet and `created_at` is the honest
 * clock. Orders placed before this column existed have an empty updated_at,
 * hence the fallback rather than a null check.
 */
export function stalledOrders(thresholds: {
  pendingMinutes: number;
  readyMinutes: number;
  deliveryMinutes: number;
}): StalledOrder[] {
  const limits: Partial<Record<OrderStatus, number>> = {
    pending: thresholds.pendingMinutes,
    ready: thresholds.readyMinutes,
    on_the_way: thresholds.deliveryMinutes,
  };

  const rows = db
    .prepare(
      `SELECT * FROM orders
        WHERE status IN ('pending', 'ready', 'on_the_way')
          AND stall_alerted_at IS NULL
        ORDER BY id ASC`,
    )
    .all() as unknown as Parameters<typeof hydrateOrder>[0][];

  const now = Date.now();
  const stalled: StalledOrder[] = [];

  for (const row of rows) {
    const order = hydrateOrder(row);
    const limit = limits[order.status];
    // A threshold of 0 or less switches that stage off rather than alerting on
    // everything the moment it is placed.
    if (!limit || limit <= 0) continue;

    const since = new Date(row.updated_at || row.created_at).getTime();
    if (!Number.isFinite(since)) continue;

    const minutes = Math.floor((now - since) / 60_000);
    if (minutes >= limit) stalled.push({ order, minutes });
  }
  return stalled;
}

/** Marks an order as reported, so the same stall is not announced twice. */
export function markStallAlerted(orderNo: string): void {
  db.prepare(`UPDATE orders SET stall_alerted_at = ? WHERE order_no = ?`).run(nowIso(), orderNo);
}

/** Orders still needing action, oldest first — the dispatcher's work queue. */
/**
 * Deliveries that are done, for drawing where the work actually went.
 *
 * Bounded twice on purpose - by days and by count - because this is the one
 * query on the dispatch map that grows for ever. A shop two years in has
 * tens of thousands of these, and a page that tries to draw all of them is
 * a page that stops opening on the phone it is needed on.
 *
 * Only the ones with a pin. A delivery nobody pinned has no place on a map,
 * and inventing one from the written address would put a dot on a village
 * centre and call it a doorstep.
 */
export function deliveredSince(days: number, limit = 500): OrderRecord[] {
  const since = new Date(Date.now() - Math.max(1, days) * 86400000).toISOString();
  const rows = db
    .prepare(
      `SELECT * FROM orders
        WHERE status = 'delivered' AND latitude IS NOT NULL AND longitude IS NOT NULL
          AND COALESCE(delivered_at, updated_at, created_at) >= ?
        ORDER BY id DESC LIMIT ?`,
    )
    .all(since, limit) as unknown as Parameters<typeof hydrateOrder>[0][];
  return rows.map(hydrateOrder);
}

export function openOrders(limit = 10): OrderRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM orders WHERE status IN ('pending','confirmed','on_the_way')
       ORDER BY id ASC LIMIT ?`,
    )
    .all(limit) as unknown as Parameters<typeof hydrateOrder>[0][];
  return rows.map(hydrateOrder);
}

/**
 * When this customer last messaged us. WhatsApp only permits free-form replies
 * within 24 hours of that moment; outside it a approved template is required.
 */
export function lastInboundAt(phone: string): Date | null {
  const row = db
    .prepare(
      `SELECT created_at FROM message_log WHERE phone = ? AND direction = 'in'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(phone) as { created_at: string } | undefined;
  if (!row) return null;
  const at = new Date(row.created_at);
  return Number.isNaN(at.getTime()) ? null : at;
}

export function withinServiceWindow(phone: string): boolean {
  const last = lastInboundAt(phone);
  if (!last) return false;
  return Date.now() - last.getTime() < 24 * 60 * 60 * 1000;
}

/* ---------------------------------------------------------------- identity */

/**
 * How long a confirmation lasts. Matched to the conversation session: a customer
 * who confirmed an hour ago should not be asked again mid-order, but someone
 * returning next week is re-checked, because a phone can change hands.
 */
const IDENTITY_TTL_MS = 12 * 60 * 60 * 1000;

export type CustomerIdentity = {
  phone: string;
  /** Confirmed by the customer, and safe to deliver to. */
  name: string | null;
  address: string | null;
  contactPhone: string | null;
  /** The delivery pin. Null until the customer shares one; checkout needs it. */
  location: SavedPin | null;
  /** From WhatsApp. A hint to offer, never a fact to rely on. */
  profileName: string | null;
  confirmedAt: string | null;
  confirmed: boolean;
};

export function getIdentity(phone: string): CustomerIdentity {
  const row = db
    .prepare(
      `SELECT ${CUSTOMER_COLUMNS}, profile_name, identity_confirmed_at
       FROM customers WHERE phone = ?`,
    )
    .get(phone) as
    | (CustomerRow & { profile_name: string | null; identity_confirmed_at: string | null })
    | undefined;

  if (!row) {
    return {
      phone,
      name: null,
      address: null,
      contactPhone: null,
      location: null,
      profileName: null,
      confirmedAt: null,
      confirmed: false,
    };
  }

  const at = row.identity_confirmed_at ? new Date(row.identity_confirmed_at) : null;
  const fresh =
    at !== null && !Number.isNaN(at.getTime()) && Date.now() - at.getTime() < IDENTITY_TTL_MS;

  return {
    phone: row.phone,
    name: row.name,
    address: row.address,
    contactPhone: row.contact_phone,
    location: pinFromRow(row),
    profileName: row.profile_name,
    confirmedAt: row.identity_confirmed_at,
    confirmed: fresh,
  };
}

/** Records the WhatsApp profile name without treating it as the customer's name. */
export function setProfileName(phone: string, profileName: string): void {
  db.prepare(
    `INSERT INTO customers (phone, profile_name, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET profile_name = excluded.profile_name, updated_at = excluded.updated_at`,
  ).run(phone, profileName.trim(), nowIso(), nowIso());
}

export function confirmIdentity(phone: string): void {
  db.prepare(`UPDATE customers SET identity_confirmed_at = ?, updated_at = ? WHERE phone = ?`).run(
    nowIso(),
    nowIso(),
    phone,
  );
}

/* ------------------------------------------------------- transaction record */

export type CustomerRecord = {
  phone: string;
  name: string | null;
  profileName: string | null;
  address: string | null;
  contactPhone: string | null;
  location: SavedPin | null;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  orderCount: number;
  totalSpend: number;
  orders: OrderRecord[];
};

/** The full trading history for one phone number. */
export function customerRecord(phone: string, orderLimit = 20): CustomerRecord {
  const identity = getIdentity(phone);
  const summary = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS spend,
              MIN(created_at) AS first, MAX(created_at) AS last
       FROM orders WHERE phone = ? AND status != 'cancelled'`,
    )
    .get(phone) as { count: number; spend: number; first: string | null; last: string | null };

  const rows = db
    .prepare(`SELECT * FROM orders WHERE phone = ? ORDER BY id DESC LIMIT ?`)
    .all(phone, orderLimit) as unknown as Parameters<typeof hydrateOrder>[0][];

  return {
    phone,
    name: identity.name,
    profileName: identity.profileName,
    address: identity.address,
    contactPhone: identity.contactPhone,
    location: identity.location,
    firstOrderAt: summary.first,
    lastOrderAt: summary.last,
    orderCount: summary.count,
    totalSpend: summary.spend,
    orders: rows.map(hydrateOrder),
  };
}

/**
 * This kitchen's own orders that are not finished with, newest first.
 *
 * Separate from `openOrders`, which is the dispatcher's global queue and takes
 * its limit BEFORE anybody filters it by outlet. Measured: a kitchen sending
 * `orders` with a $500 delivery of its own on the road was answered "Nothing
 * waiting on you right now 🎉", because the twenty orders that queue returns
 * were all older taxis and the kitchen's never came into view. A kitchen
 * asking about its own work must be asked of the book by outlet, not handed
 * a slice of somebody else's queue.
 *
 * `ready` counts too. It is the stage a cook cares most about - food made, on
 * the counter, waiting for somebody to come for it - and the global queue
 * leaves it out.
 */
export function liveOrdersForOutlet(outletId: number, limit = 20): OrderRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM orders
        WHERE outlet_id = ?
          AND status NOT IN ('delivered','cancelled','returned')
        ORDER BY id DESC LIMIT ?`,
    )
    .all(outletId, limit) as unknown as Parameters<typeof hydrateOrder>[0][];
  return rows.map(hydrateOrder);
}

/**
 * The orders of this kitchen's that those four digits belong to.
 *
 * EVERY MATCH, NOT THE FIRST, because four digits are not a unique key here.
 * The digits are random, and a kitchen can have twenty orders out at once, so
 * two of them sharing four digits is possible. The customer's own lookup does
 * not have this problem: there the digits must arrive FROM the number the
 * order is going to, and the number is the proof. A kitchen has no such
 * anchor, so an ambiguity has to be said out loud rather than guessed between.
 *
 * NOT A FAULT ANYBODY HAS SEEN. It was written as one - read off a check that
 * was failing for an entirely different reason - and that reading was wrong.
 * It is a guard, and this note says so rather than claiming a measurement.
 *
 * The digits a kitchen holds are the ones it forwarded to its customer, so
 * this is the natural thing for a cook to quote when the customer telephones
 * asking where the food is. Only this kitchen's own orders are searched: four
 * digits are not a key anybody may use to read another outlet's deliveries.
 */
export function outletOrdersByCode(outletId: number, digits: string): OrderRecord[] {
  const four = digits.replace(/[^0-9]/g, '');
  if (!/^\d{4}$/.test(four)) return [];
  return liveOrdersForOutlet(outletId, 50).filter((o) => deliveryCodeFor(o.orderNo) === four);
}
