import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import { config, assertWhatsAppConfigured, money, dutyLimits } from './config.ts';
import { isLanguage, type Language } from './language.ts';
import { pinPageHtml, PIN_PATH, browserMapKey } from './pin-page.ts';
import { productCount, photoCoverage, searchMissCount, menuMissCount, menuMissPeople, unansweredCount, listOutlets, everyKitchen, menuItemCount, orderCounts, associateNumbers, associatesNeverSeen, pendingHelpCount, onDutyCount, waitingCount, basesInUse } from './db/repo.ts';
import { topics } from './knowledge.ts';
import { importCsvText } from './catalog/import-csv.ts';
import { importOutletsText, importMenuText, fillMissingOutletDetails } from './catalog/import-menu.ts';
import { importAssociatesText } from './catalog/import-associates.ts';
import { startStallWatch } from './stalls.ts';
import { startDutyWatch } from './duty-check-in.ts';
import { startSilentKitchenWatch } from './kitchen-open.ts';
import { deliveryFault } from './delivery-watch.ts';
import { learnStreetsFromHistory, loadStreetsFromMap, sweepRenamedStreets } from './db/repo.ts';
import { getOutlet, whatsappNumber } from './db/repo.ts';
import { kitchensPageHtml, menuPageHtml } from './menu-page.ts';
import {
  ordersCsv,
  ordersJson,
  listSnapshots,
  writeSnapshot,
  backupDirectory,
  startBackupSchedule,
} from './backup.ts';
import { hoursStatus } from './hours.ts';
import { whatsappRouter, webhookStats } from './channels/whatsapp.ts';
import {
  QR_PATH, MENU_PATH, waLinkFor, isServiceCode, serviceMessageFor, placeFromSlug,
  isHereCode, hereMessageFor, isPointsCode, pointsMessageFor,
} from './outlet-qr.ts';
import type { ServiceCode } from './outlet-qr.ts';
import {
  pinFromText, patronTaxiMessage, patronPlaceWords, nameFromSlug,
} from './patron-taxi.ts';
import { sendStats, deliveryStats, learnOwnNumber } from './channels/whatsapp-send.ts';
import { warnStaff, flushHelpRequests } from './notifications.ts';
import { mountDispatchMap, dispatchMapOn } from './dispatch-map.ts';
import { applyScheduledReset } from './reset.ts';
import { loadZonesFromDisk, zoneCount } from './zones.ts';
import { loadUpliftContactsFromDisk } from './uplift-contacts.ts';
import { simulatorRouter } from './channels/simulator.ts';
import { placesLocated } from './place-coords.ts';
import { landmarkCount } from './landmark-memory.ts';
import { ensureImagesDirectory, imagesDirectory, refreshImages, imageCount } from './product-images.ts';

/**
 * Loads the catalogue from the committed CSV.
 *
 * Two modes. By default it only seeds an empty catalogue — first boot on a fresh
 * hosted disk. With CATALOG_SYNC_ON_BOOT it re-imports every time and
 * deactivates anything absent from the file, which makes the committed CSV the
 * source of truth: on a host with no shell, that is the only way to correct a
 * live catalogue, including removing a product that must not be sold.
 *
 * Deactivation is safe by construction — the importer skips it when no rows
 * parsed, so a truncated or unreadable CSV cannot empty the shop. Products are
 * marked inactive rather than deleted, so past orders keep their history.
 */
/**
 * Restaurants and menus, on the same principle as the grocery catalogue.
 *
 * Outlets first — a menu row names its outlet and is skipped if that outlet is
 * not there yet. Re-imported on every boot when syncing, since a menu changes
 * far more often than a shop's shelves and is the thing an owner will want to
 * correct from a commit rather than a shell they do not have.
 */
function loadMenus(): void {
  if (!config.seedOutletsPath || !config.seedMenuPath) return;

  const outletsFile = path.resolve(config.seedOutletsPath);
  const menuFile = path.resolve(config.seedMenuPath);
  for (const [name, file] of [
    ['SEED_OUTLETS_PATH', outletsFile],
    ['SEED_MENU_PATH', menuFile],
  ] as const) {
    if (!fs.existsSync(file)) {
      console.warn(`[menu] ${name} points at a missing file: ${file}`);
      return;
    }
  }

  // Counted among the kitchens, not among every shop. This import seeds
  // outlets.csv and menu.csv, which are kitchens — and since the house grocery
  // is created the moment the database opens, there is now always at least one
  // outlet. Asking "are there any outlets?" would therefore answer yes on a
  // brand new hosted disk and skip the seed for good, leaving a fresh
  // deployment with no restaurants and no menus and nothing saying why.
  const existing = listOutlets('restaurant').length;
  if (existing > 0 && !config.catalogSyncOnBoot) {
    // Set up already, so the file is not reimported - it would undo every edit
    // made since from somebody's phone. But a shop still missing its number,
    // its pickup address or its pin is a shop that cannot be reached or found,
    // and the file is the only way to tell a hosted deployment anything. Those
    // blanks are filled; nothing already set is touched.
    try {
      for (const { code, fields } of fillMissingOutletDetails(fs.readFileSync(outletsFile, 'utf8'))) {
        console.log(`[menu] ${code}: filled in ${fields.join(' and ')} from ${path.basename(outletsFile)}`);
      }
    } catch (err) {
      console.error('[menu] could not read the outlets file:', err);
    }
    return;
  }

  try {
    const outlets = importOutletsText(fs.readFileSync(outletsFile, 'utf8'));
    const menu = importMenuText(fs.readFileSync(menuFile, 'utf8'));
    console.log(`[menu] ${outlets.imported} outlet(s), ${menu.items} menu item(s)`);

    for (const bad of [...outlets.skipped, ...menu.skipped].slice(0, 5)) {
      console.warn(`[menu] line ${bad.line}: ${bad.reason}`);
    }
    // Logged loudly on every boot, not once: an item WhatsApp prohibits is the
    // kind of thing that quietly reappears when somebody re-exports a menu.
    for (const refused of menu.refused) {
      console.log(`[menu] refused "${refused.name}" — ${refused.reason}`);
    }
  } catch (err) {
    console.error('[menu] import failed; outlets left as they were:', err);
  }
}

/**
 * Who the delivery associates are. Re-read on every boot, because a committed
 * file is the only way to correct a name or a vehicle on a host with no shell.
 */
function loadAssociates(): void {
  // The dashboard first. A real list is names and mobile numbers of people
  // who work for you, and this repository is public.
  if (config.associates.trim()) {
    try {
      const result = importAssociatesText(config.associates);
      console.log(`[associates] ${result.imported} delivery associate(s) from ASSOCIATES`);
      for (const bad of result.skipped.slice(0, 5)) {
        console.warn(`[associates] line ${bad.line}: ${bad.reason}`);
      }
    } catch (err) {
      console.error('[associates] ASSOCIATES could not be read:', err);
    }
    return;
  }

  if (!config.seedAssociatesPath) return;
  const file = path.resolve(config.seedAssociatesPath);
  if (!fs.existsSync(file)) {
    console.warn(`[associates] SEED_ASSOCIATES_PATH points at a missing file: ${file}`);
    return;
  }
  try {
    const result = importAssociatesText(fs.readFileSync(file, 'utf8'));
    console.log(`[associates] ${result.imported} delivery associate(s)`);
    for (const bad of result.skipped.slice(0, 5)) {
      console.warn(`[associates] line ${bad.line}: ${bad.reason}`);
    }
  } catch (err) {
    console.error('[associates] import failed; the directory is unchanged:', err);
  }
}

function loadCatalogue(): void {
  if (!config.seedCatalogPath) return;

  const file = path.resolve(config.seedCatalogPath);
  if (!fs.existsSync(file)) {
    console.warn(`[catalog] SEED_CATALOG_PATH points at a missing file: ${file}`);
    return;
  }

  const existing = productCount();
  const syncing = config.catalogSyncOnBoot;
  if (existing > 0 && !syncing) return;

  try {
    const result = importCsvText(
      fs.readFileSync(file, 'utf8'),
      syncing && existing > 0,
      config.restrictedSkus,
    );
    const mode = existing === 0 ? 'seeded empty catalogue' : 'synced from CSV';
    console.log(`[catalog] ${mode}: ${result.imported} product(s) from ${path.basename(file)}`);

    const excluded = result.skipped.filter((s) => s.reason.includes('restricted'));
    if (excluded.length > 0) {
      console.log(`[catalog] held back ${excluded.length} restricted SKU(s): ${config.restrictedSkus.join(', ')}`);
    }
    const other = result.skipped.length - excluded.length;
    if (other > 0) {
      console.warn(`[catalog] skipped ${other} bad row(s); run the importer locally to see why`);
    }
    if (syncing && existing > 0 && result.imported > 0) {
      console.log(`[catalog] anything absent from the CSV is now inactive (was ${existing}, now ${productCount()})`);
    } else if (syncing && result.imported === 0) {
      console.warn('[catalog] CSV yielded no rows — catalogue left untouched rather than emptied');
    }
  } catch (err) {
    console.error('[catalog] import failed, leaving the existing catalogue alone:', err);
  }
}

/**
 * Associates nobody can reach yet, named at boot.
 *
 * WhatsApp carries a free-form message only within 24 hours of that number's
 * last message TO the shop. An associate who has never messaged it cannot be
 * sent a job card at all - and the way a shop currently discovers that is an
 * order going cold on a counter while `/health` reports the send as a success,
 * because the Graph API accepting a message is not the same as anybody getting
 * one.
 *
 * A warning, not a refusal: the number may be perfectly right and its owner
 * simply has not opened the chat yet, which one message from them fixes.
 */
function warnAboutUnreachableAssociates(): void {
  const unseen = associatesNeverSeen();
  if (unseen.length === 0) return;

  for (const a of unseen) {
    console.warn(
      `[associates] +${a.phone}${a.name ? ` (${a.name})` : ''} has never messaged the shop — nothing can be sent to them until they do`,
    );
  }
  void warnStaff(
    [
      `⚠️ ${unseen.length} delivery associate(s) cannot be reached yet:`,
      ...unseen.map((a) => `+${a.phone}${a.name ? ` — ${a.name}` : ''}`),
      '',
      'WhatsApp will not carry a job card to a number that has never messaged the shop. Ask them to send *on* to this number.',
    ].join(String.fromCharCode(10)),
  ).catch(() => {});
}

// First of all, and before anything is served: a reset asked for by
// RESET_SHOP. Ahead of the catalogue and the menus so the shop that comes up
// is the one the wipe left behind, and so the snapshot it takes is of the
// database as it was found.
await applyScheduledReset();

loadZonesFromDisk();
// Said out loud at boot, and not on the first parcel of the day: a row in
// data/uplift-contacts.csv naming a place no book holds would otherwise be
// refused silently, and the sticker it was written for would go on asking a
// customer for the name the shop was told.
loadUpliftContactsFromDisk();
loadCatalogue();
loadMenus();
loadAssociates();
warnAboutUnreachableAssociates();

// Customers who asked for a person while nobody was reachable. They were told
// it was written down and somebody would come back to them; this is that.
// The duty limits, said out loud at boot, because an override that nobody can
// see is an override nobody remembers is on.
{
  const limits = dutyLimits();
  if (limits.override) {
    console.log(
      `[duty] ${limits.override.hours} hours a day until the end of ${limits.override.until}, then back to ${config.dutyHoursPerDay}`,
    );
  } else {
    console.log(`[duty] ${config.dutyHoursPerDay} hours a day, shifts lapsing after ${config.dutyHours}`);
  }
}

void flushHelpRequests().catch((err) =>
  console.error('[notify] waiting help requests could not be flushed:', err),
);
startStallWatch();
startDutyWatch();
startSilentKitchenWatch();
// Once, if the table is empty: a shop with finished orders already knows
// most of the streets it serves.
learnStreetsFromHistory();
loadStreetsFromMap();
// After the loader, not before: the CSV brings the new name in and this
// takes the old one out.
sweepRenamedStreets();
startBackupSchedule();

const app = express();
app.disable('x-powered-by');

// The raw body is kept so the WhatsApp webhook signature can be verified against
// the exact bytes Meta signed — a re-serialised object would not match.
app.use(
  express.json({
    // A base64 photo of a shopping list runs to several megabytes; the default
    // 100kb, and even 1mb, silently rejects them.
    limit: '8mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);

/**
 * Health and configuration status.
 *
 * Reports only whether each secret is *present*, never its value — enough to
 * diagnose a half-configured deploy from outside without leaking anything. The
 * commit hash comes from Render and confirms which build is actually serving.
 */
/**
 * Where a restaurant's QR code lands, and the only thing it does is send the
 * phone into WhatsApp with the message already typed.
 *
 * THE REDIRECT IS THE POINT. The printed code holds this path and not the
 * WhatsApp link, so the number and the wording of the prompt live here, where
 * they can change without anybody reprinting a sticker. `outlet-qr.ts` has
 * the whole argument.
 *
 * 302 and not 301: a permanent redirect is cached by the phone, and the whole
 * reason this hop exists is to be able to change where it goes.
 *
 * NO CUSTOMER EVER SEES AN ERROR PAGE if it can be helped. A code that has
 * been printed is out of the shop's hands, so an unknown code, a paused
 * kitchen or a number the base does not know yet all send the scanner into
 * WhatsApp anyway where there is any way to - the agent can answer a person,
 * and a browser error cannot.
 */
// TWO ROUTES AND NOT ONE OPTIONAL PARAMETER. Express 5 parses paths with
// path-to-regexp v8, which REFUSES `:place?` outright - it throws on the way
// up, so the whole service fails to boot rather than serving one route badly.
// Shipped once and caught only by starting the server: the deploy failed, the
// previous build kept serving, and nothing in the suite had ever booted this
// file. Two plain paths say the same thing and cannot be parsed wrongly.
const qrRedirect = (req: Request, res: Response): void => {
  const code = String(req.params.code ?? '').trim();
  const slug = String(req.params.place ?? '').trim();
  const spot = String(req.params.spot ?? '').trim();
  const outlet = code ? getOutlet(code) : null;
  const number = whatsappNumber();

  // No number means no link to send them to, and that is the shop's fault
  // rather than the customer's. Say so in a sentence a person can act on.
  if (!number) {
    console.error(
      `[qr] ${code || '(no code)'} scanned, but the shop does not know its own WhatsApp ` +
        `number yet. It is learned from the first inbound message, or set ` +
        `STORE_WHATSAPP_NUMBER.`,
    );
    res.status(503).type('html').send(
      `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">` +
        `<body style="font:16px/1.5 system-ui;margin:2rem;max-width:30rem">` +
        `<h1 style="font-size:1.2rem">${escapeHtml(config.store.name)}</h1>` +
        `<p>Sorry — this code is not ready yet. Please message us on WhatsApp instead.</p>`,
    );
    return;
  }

  // A SIGN-UP AND NOTHING ELSE: no shop, no service, no place. It carries one
  // sentence and the base reads her number off the message itself.
  if (!outlet && isPointsCode(code)) {
    res.redirect(302, `https://wa.me/${number}?text=${encodeURIComponent(pointsMessageFor())}`);
    return;
  }

  // A PLACE AND NO SERVICE, which is a code that asks instead of choosing.
  // It writes only where the person is standing; the two taps that follow
  // are the base's, not the sticker's. Without a place it has nothing the
  // welcome screen does not say better, so it goes there with no words
  // typed - a code is allowed to know less than a customer.
  if (!outlet && isHereCode(code)) {
    const place = slug ? placeFromSlug(slug) : '';
    if (slug && !place) {
      console.error(`[qr] HERE code names a place nobody knows: ${JSON.stringify(slug)}`);
    }
    const text = hereMessageFor(place);
    res.redirect(
      302,
      text ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : `https://wa.me/${number}`,
    );
    return;
  }

  // A SERVICE RATHER THAN A SHOP, and for a taxi the place it is stuck to.
  // A code on a wall is AT somewhere, so the passenger should not have to
  // type what the sticker already knows. The place is read back out of the
  // shop's own books, so the message carries the spelling the tariff holds
  // and the fare is the one the tariff prices.
  if (!outlet && isServiceCode(code)) {
    const service = code.toUpperCase() as ServiceCode;
    const place = slug ? placeFromSlug(slug) : '';

    // A PATRON'S TAXI CODE, which carries the coordinates of the table it is
    // sitting on. It is the one printed form whose place does NOT have to be
    // in the books: the pin places the patron, so the words can be the
    // restaurant's own name - which prices nowhere and is exactly what they
    // need to read back. `patron-taxi.ts` holds why.
    //
    // THE PRINTED SPELLING, not the book's, when the books do not hold it.
    // A sticker that says "A Taste of Guyana Roti Shop & Bakery" must send
    // those words, because they are what the patron is looking at.
    const pin = service === 'TAXI' && spot ? pinFromText(spot) : null;
    if (service === 'TAXI' && spot && !pin) {
      console.error(
        `[qr] TAXI code carries a coordinate that is not in Guyana: ${JSON.stringify(spot)} — ` +
          `sent on without it`,
      );
    }
    if (pin) {
      // THE COORDINATES DECIDE THE WORDS AND DO NOT APPEAR IN THEM. The
      // sentence a patron sends names where they are and nothing else; the
      // pin's job here is to name the ward when no book can place the printed
      // words, and to be read back out of the shop's own book at the other
      // end where the place is one of ours. `patronPlaceWords` is the rule.
      const named = patronPlaceWords(place || nameFromSlug(slug), pin);
      const text = patronTaxiMessage(named);
      res.redirect(302, `https://wa.me/${number}?text=${encodeURIComponent(text)}`);
      return;
    }

    // SAID ONLY WHERE IT IS ACTUALLY A PROBLEM. This was logged before the
    // pin was read, so a patron code for a place no book holds - which is
    // the whole thing the coordinates buy - reported "names a place nobody
    // knows" on every scan while working perfectly.
    if (slug && !place) {
      console.error(`[qr] ${service} code names a place nobody knows: ${JSON.stringify(slug)}`);
    }

    const text = serviceMessageFor(service, place);
    res.redirect(302, `https://wa.me/${number}?text=${encodeURIComponent(text)}`);
    return;
  }

  // An unknown code still goes to WhatsApp, with no outlet named: somebody
  // standing in a restaurant holding a phone is better served by a shop that
  // answers than by a 404. Logged, because a code nobody recognises is either
  // a typo on a sticker or a sticker from a build that no longer runs.
  if (!outlet) {
    console.error(`[qr] no outlet has the code ${JSON.stringify(code)} — scan sent to the shop`);
    res.redirect(302, `https://wa.me/${number}`);
    return;
  }

  const link = waLinkFor(outlet, number);
  if (!link) {
    res.redirect(302, `https://wa.me/${number}`);
    return;
  }
  res.redirect(302, link);
};

/**
 * A RESTAURANT'S MENU, AS A PAGE SOMEBODY CAN ORDER FROM.
 *
 * Built from the base on every request rather than generated and filed, so
 * the price on the page is the price in the kitchen's own row. The page does
 * not take the order: it writes the sentence a printed code writes, with the
 * dishes on the end, and WhatsApp carries it to the shop that already knows
 * how to take a delivery, a name and a fee.
 */
/**
 * Which language a page is read in.
 *
 * THE LINK THE CHAT SENDS KNOWS, because the base has been answering that
 * customer in their language all along. A code printed on a counter knows
 * nothing, so it falls to what the phone's browser asks for, and to English
 * after that - and the row of languages on the page settles it either way.
 *
 * NO NAME TRAVELS. This is a two-letter word out of a list of four, the
 * same bit-for-bit for everybody reading in that language. It tells a
 * forwarded link nothing about who was sent it.
 */
export function pageLanguage(req: Request): Language {
  const asked = String(req.query.l ?? '').trim().toLowerCase();
  if (isLanguage(asked)) return asked;
  // What the browser asks for, first match wins: "pt-BR,pt;q=0.9" is pt.
  const header = String(req.get('accept-language') ?? '').toLowerCase();
  for (const part of header.split(',')) {
    const tag = (part.split(';')[0] ?? '').trim().split('-')[0] ?? '';
    if (isLanguage(tag)) return tag;
  }
  return 'en';
}

const menuPage = (req: Request, res: Response): void => {
  const code = String(req.params.code ?? '').trim();
  const outlet = code ? getOutlet(code) : null;
  if (!outlet || outlet.kind !== 'restaurant' || !outlet.active) {
    res.status(404).type('text/plain').send('No menu here.');
    return;
  }
  const number = whatsappNumber();
  if (!number) {
    // A page whose button goes nowhere is worse than no page: somebody taps
    // it, nothing happens, and they do not try again.
    res.status(503).type('text/plain').send('The shop does not know its own WhatsApp number yet.');
    return;
  }
  res
    .status(200)
    .type('text/html; charset=utf-8')
    .set('Cache-Control', 'no-store')
    // ONE BIT, AND IT IS NOT A SECRET.
    //
    // `again` only decides whether the "deliver to my usual address" tick
    // is drawn. It names nobody, so a forwarded link gives a stranger a
    // tick and nothing else - and if they tap it with no address on file
    // the base simply asks, as it does for everyone it does not know.
    //
    // It is deliberately NOT a token to look anybody up with. The moment
    // this link could fetch a name or a street, forwarding it would hand
    // over a customer's front door.
    .send(menuPageHtml(outlet, number, config.publicBaseUrl ?? '', req.query.again === '1',
      pageLanguage(req)));
};

/**
 * Every kitchen on one page, under its shelf.
 *
 * ONE ADDRESS THAT OUTLIVES ITS CONTENTS. A kitchen that joins appears here
 * without anybody reprinting anything, and one that switches off greys out
 * rather than vanishing.
 *
 * Registered BEFORE the per-kitchen route so that `/menu` is this page and
 * not a lookup for a kitchen with no code.
 */
const kitchensPage = (req: Request, res: Response): void => {
  res
    .type('html')
    .set('Cache-Control', 'no-store')
    .send(kitchensPageHtml(everyKitchen(), config.publicBaseUrl ?? '', pageLanguage(req)));
};

/**
 * The map a customer moves under a pin to say exactly where they are.
 *
 * Carries nothing about them: no token, no name, nothing to look anybody
 * up with. It takes a pin and hands it straight back to the phone that is
 * holding it, through WhatsApp, which is the only road out of a page.
 */
const pinPage = (req: Request, res: Response): void => {
  const number = whatsappNumber();
  if (!number) {
    res.status(503).type('text/plain').send('The shop does not know its own WhatsApp number yet.');
    return;
  }
  res
    .status(200)
    .type('text/html; charset=utf-8')
    .set('Cache-Control', 'no-store')
    // ?trip=1 asks for both ends. The plain page stays the pickup alone,
    // because that is the one the place picker offers and the one most
    // passengers need: a destination they can NAME prices better than a
    // pin, so the two-ended page is the way out when words fail.
    .send(
      pinPageHtml(
        number,
        pageLanguage(req),
        String(req.query.trip ?? '') !== ''
          ? 'trip'
          : String(req.query.drop ?? '') !== ''
            ? 'delivery'
            : String(req.query.to ?? '') !== ''
              ? 'destination'
              : 'pickup',
      ),
    );
};

app.get(PIN_PATH, pinPage);
app.get(MENU_PATH, kitchensPage);
app.get(`${MENU_PATH}/:code`, menuPage);

app.get(`${QR_PATH}/:code`, qrRedirect);
app.get(`${QR_PATH}/:code/:place`, qrRedirect);
// AND A THIRD, for the coordinate a patron's taxi code carries. Spelled out
// like the other two and for the same reason: path-to-regexp v8 refuses an
// optional parameter outright and takes the whole service down with it on the
// way up. Three plain paths cannot be parsed wrongly.
app.get(`${QR_PATH}/:code/:place/:spot`, qrRedirect);

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

app.get('/health', (_req: Request, res: Response) => {
  const wa = config.whatsapp;
  const whatsapp = {
    phoneNumberId: Boolean(wa.phoneNumberId),
    accessToken: Boolean(wa.accessToken),
    appSecret: Boolean(wa.appSecret),
    verifyToken: Boolean(wa.verifyToken),
  };

  res.json({
    ok: true,
    store: config.store.name,
    // The shop's own trading window, so a change to STORE_HOURS can be
    // confirmed without a shell — and so "why did it say we are closed?" has
    // an answer that does not depend on reading the dashboard.
    storeHours: config.store.hours,
    storeOpen: hoursStatus(config.store.hours).state,
    products: productCount(),
    productsWithPhotos: photoCoverage().withPhoto,
    localImageFiles: imageCount(),
    // A count only. The phrases themselves are customer-typed text and go to
    // staff over WhatsApp, not onto a public URL.
    unmetSearches30d: searchMissCount(30),
    // How often the opening screen was sent back to a message it could not
    // act on, and to how many different people. Reported before anything is
    // changed on the strength of a guess: `staff → ignored` lists the words.
    menuResent30d: menuMissCount(30),
    menuResentPeople30d: menuMissPeople(30),
    // The knowledge base. 0 answers means data/knowledge.md did not reach the
    // machine, and the agent is back to answering from nothing.
    knowledgeAnswers: topics().length,
    // Asked and not written down: `staff → questions` lists the words.
    unansweredQuestions30d: unansweredCount(30),
    menuItems: menuItemCount(),
    outlets: listOutlets().length,
    outletsTakingOrders: listOutlets().filter((o) => o.accepting).length,
    // Enough to diagnose "the kitchen never got its ticket" without a shell:
    // whether each outlet has somewhere to send one, and whether any order has
    // ever been placed. Booleans rather than the number itself — this URL is
    // public and a kitchen's phone number is not ours to publish.
    outletDetail: listOutlets().map((o) => ({
      code: o.code,
      name: o.name,
      kitchenNumber: Boolean(o.whatsapp),
      pickupPin: o.pickupLat !== null && o.pickupLng !== null,
      accepting: Boolean(o.accepting),
      open: hoursStatus(o.hours).state,
    })),
    orders: orderCounts(),
    // Whether the trading record is being copied, and how recently. Never the
    // token, and never a path to the data itself — a count and a timestamp are
    // enough to notice that backups have silently stopped.
    // Whether the dispatch map is mounted. From outside, a missing token and
    // a too-short one look the same - 404 - so this is the only way to tell
    // "my link is wrong" from "the page was never switched on".
    dispatchMap: dispatchMapOn(),
    backup: {
      configured: Boolean(config.backup.token),
      snapshots: listSnapshots().length,
      latest: listSnapshots().at(-1)?.modified ?? null,
    },
    whatsappReady: Object.values(whatsapp).every(Boolean),
    config: {
      anthropicKey: Boolean(config.anthropic.apiKey),
      effort: config.anthropic.effort,
      whatsapp,
      simulatorEnabled: config.enableSimulator,
      // A count, never the numbers — enough to confirm dispatch is wired up.
      staffNumbers: config.staffNumbers.length,
      // Active associates in the directory, which is who dispatch can reach.
      // DRIVER_NUMBERS only seeds it, so its length answers a question nobody
      // is asking once the shop has edited its own list.
      driverNumbers: associateNumbers().length,
      // The bases people work from, and how many work from each.
      //
      // Worth reading next to `deliveryZones`: a base whose words the tariff
      // cannot place is reported here exactly as written and will never match
      // a job, which is the one way this goes wrong quietly. A base reading
      // "Linden" puts those drivers first for every booking in the town; one
      // reading "Lindon" puts them nowhere.
      bases: basesInUse(),
      // Places in the delivery tariff. 0 means every delivery is the flat fee.
      deliveryZones: zoneCount(),
      // How many of those places a pin can be checked against. The rest are
      // not checkable, and the shop says nothing about them rather than
      // accusing somebody of mis-pinning their own address.
      placesLocated: placesLocated(),
      // The landmark book, which is the only way to tell from outside that
      // data/landmarks.csv actually reached the machine.
      //
      // It is read on first use rather than at boot, so asking for this is
      // what loads it - which is the point. A deploy that shipped the code
      // and not the CSV reads 0 here and is otherwise indistinguishable from
      // a working one: every landmark simply goes unrecognised, and a fare
      // that was never quoted leaves no trace.
      landmarks: landmarkCount(),
      // WHETHER, NOT WHAT. A key is a secret and /health is public; this
      // says only that one is set, which is the thing anybody needs to
      // know when the map page shows its apology instead of a map.
      mapPage: browserMapKey() !== '',
      // The circle, which now judges only a pin the tariff cannot place.
      // Reported because the two rules used to disagree silently, and the
      // first question when they do is what the circle actually is.
      serviceArea: config.store.serviceArea
        ? `${config.store.serviceArea.radiusKm} km`
        : 'not set — the tariff alone decides',
      // Customers who asked for a person and are still waiting to be passed on.
      pendingHelp: pendingHelpCount(),
      // Customers turned away because nobody was on the road, who will be
      // gone back to when somebody clocks on. A number that stays high with
      // associatesOnDuty at 0 is the shop losing work it already had.
      waitingForACar: waitingCount(config.waitingListMinutes),
      // On the road right now. 0 means orders are being refused.
      associatesOnDuty: onDutyCount(),
      // The duty limits in force now, and the override if one is. Reported
      // because they are set in two places — the blueprint and the dashboard
      // — and this is the copy that is actually running.
      dutyHours: dutyLimits(),
      // How long before a clock-in lapses the shop asks "still out?". 0 means
      // the lapse is silent, as it was before.
      dutyCheckInMinutes: config.dutyCheckInMinutes,
      // How many jobs one associate may hold. A busy associate is offered
      // nothing, so this figure decides how long a taxi or a second order
      // waits for somebody. 0 means no cap. Reported because it is set in two
      // places — the blueprint and the dashboard — and this is the one that
      // is actually running.
      maxJobsPerAssociate: config.maxJobsPerAssociate,
      databasePath: config.databasePath,
    },
    webhooks: webhookStats,
    outbound: sendStats,
    // Standing, and read from the database rather than from memory: the
    // counters below are wiped by every deploy, which is how a fault
    // nineteen hours old kept reading as clean.
    deliveryFault: deliveryFault(),
    // What Meta says became of them. `outbound.sent` only means the Graph API
    // accepted the message; this is the half that says somebody got it.
    delivery: deliveryStats,
    commit: (process.env.RENDER_GIT_COMMIT ?? 'local').slice(0, 7),
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// Product photos. WhatsApp fetches these itself, so they must be public and
// unauthenticated — they are pictures of groceries, nothing sensitive.
ensureImagesDirectory();
app.use(
  '/images',
  express.static(imagesDirectory(), {
    dotfiles: 'deny',
    index: false,
    maxAge: '7d',
    // Falls through on a miss so a missing photo is a plain 404, not a 500 from
    // the error handler.
  }),
);

/**
 * The backup downloads.
 *
 * This is the one route on the service that hands out customer names, home
 * addresses and GPS pins in bulk, so it is the one route with a password. Three
 * rules, in order of how much they matter:
 *
 *   1. No token, no routes. Not a 401 — the paths simply do not exist, so a
 *      half-configured deploy cannot leave the customer list open while
 *      somebody means to get round to setting it.
 *   2. A short token is refused like no token at all. A four-character password
 *      on a URL that returns every address is worse than nothing, because it
 *      reads as protection.
 *   3. The comparison is timing-safe, and a wrong token gets a flat 404 — the
 *      same answer as an unconfigured service, so probing cannot tell the
 *      difference between "wrong password" and "no such thing here".
 */
const BACKUP_TOKEN_MIN = 24;

function mountBackupRoutes(): void {
  const token = config.backup.token;
  if (!token) {
    console.log('[backup] BACKUP_TOKEN is not set — download routes are off');
    return;
  }
  if (token.length < BACKUP_TOKEN_MIN) {
    console.warn(
      `[backup] BACKUP_TOKEN is only ${token.length} characters. Downloads stay off: this URL ` +
        `returns every customer address, so it needs at least ${BACKUP_TOKEN_MIN}.`,
    );
    return;
  }

  const expected = Buffer.from(token, 'utf8');

  /**
   * Accepts the token as a bearer header or as `?key=`.
   *
   * The query form exists because the person who needs this is holding a phone,
   * not a terminal, and a link they can tap is the difference between a backup
   * taken weekly and one taken never. The cost is real and worth stating: a URL
   * lands in the host's request log, so treat the link itself as the password
   * and rotate BACKUP_TOKEN if it goes anywhere it should not.
   */
  function authorised(req: Request): boolean {
    const header = req.get('authorization') ?? '';
    const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
    const supplied = bearer || String(req.query.key ?? '');
    if (!supplied) return false;

    const given = Buffer.from(supplied, 'utf8');
    // timingSafeEqual throws on a length mismatch, which would itself leak the
    // length, so the lengths are compared into the same boolean first.
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  }

  const router = express.Router();

  router.use((req: Request, res: Response, next: NextFunction) => {
    if (!authorised(req)) {
      res.sendStatus(404);
      return;
    }
    // Belt and braces for anything between here and the browser: a customer
    // list must not sit in a proxy cache or a history entry.
    res.set('Cache-Control', 'no-store, private');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  /** What there is to download, and when the last snapshot was taken. */
  router.get('/', (req: Request, res: Response) => {
    const key = String(req.query.key ?? '');
    const link = (p: string): string => (key ? `${p}?key=${encodeURIComponent(key)}` : p);
    const snapshots = listSnapshots();

    res.json({
      orders: orderCounts(),
      download: {
        spreadsheet: link('/backup/orders.csv'),
        json: link('/backup/orders.json'),
        database: link('/backup/store.db'),
      },
      snapshotsOnDisk: snapshots.length,
      latestSnapshot: snapshots.at(-1)?.modified ?? null,
      snapshotDirectory: backupDirectory(),
      note: 'Snapshots live on the same disk as the database. Download a copy to keep one elsewhere.',
    });
  });

  /** Every order as a spreadsheet. Dated filename, so copies do not overwrite. */
  router.get('/orders.csv', (_req: Request, res: Response) => {
    const stamp = new Date().toISOString().slice(0, 10);
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="orders-${stamp}.csv"`);
    res.send(ordersCsv());
  });

  router.get('/orders.json', (_req: Request, res: Response) => {
    const stamp = new Date().toISOString().slice(0, 10);
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="orders-${stamp}.json"`);
    res.send(ordersJson());
  });

  /**
   * The whole database.
   *
   * A snapshot is taken on demand rather than serving yesterday's file, because
   * somebody who asks for the database wants the state now — and because
   * streaming the live file while SQLite is writing to it is how you get a
   * backup that restores into a corrupt database.
   */
  router.get('/store.db', async (_req: Request, res: Response) => {
    try {
      const snap = await writeSnapshot();
      res.set('Content-Type', 'application/octet-stream');
      res.set('Content-Disposition', `attachment; filename="${path.basename(snap.file)}"`);
      res.sendFile(snap.file);
    } catch (err) {
      console.error('[backup] on-demand snapshot failed:', err);
      res.status(500).send('Could not take a snapshot. Check the service logs.');
    }
  });

  app.use('/backup', router);
  console.log('[backup] downloads at /backup (token required)');
}

mountBackupRoutes();

// Every open job on one map, behind the same token. Mounted beside the
// backup routes because it guards the same thing: a page of customer names,
// addresses and telephone numbers.
mountDispatchMap(app);

app.use('/whatsapp', whatsappRouter);

if (config.enableSimulator) {
  app.use('/simulator', simulatorRouter);
  app.get('/', (_req: Request, res: Response) => res.redirect('/simulator'));
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[server] unhandled error:', err);
  if (!res.headersSent) res.sendStatus(500);
});

app.listen(config.port, () => {
  const missing = assertWhatsAppConfigured();
  const products = productCount();

  console.log('');
  console.log(`  ${config.store.name} — WhatsApp delivery agent`);
  console.log(`  listening on http://localhost:${config.port}`);
  console.log('');
  const photos = photoCoverage();
  const onDisk = refreshImages();
  // Split, because one total hides the thing an operator wants to check: that
  // the groceries are there AND that the restaurants arrived.
  const outlets = listOutlets();
  const menuItems = outlets.length === 0 ? 0 : menuItemCount();
  console.log(
    `  catalog       ${products - menuItems} grocery item(s), ${photos.withPhoto} with photo URLs`,
  );
  if (outlets.length > 0) {
    const paused = outlets.filter((o) => !o.accepting).length;
    console.log(
      `  restaurants   ${outlets.length} outlet(s), ${menuItems} menu item(s)` +
        (paused > 0 ? ` — ${paused} paused` : ''),
    );
  }
  console.log(`  images        ${onDisk} file(s) in ${imagesDirectory()}`);
  if (onDisk > 0 && !config.publicBaseUrl) {
    console.warn('  ! PUBLIC_BASE_URL is not set, so disk photos cannot be sent to WhatsApp.');
  }
  console.log(
    `  delivery      ${money(config.store.deliveryFee)}` +
      (config.store.freeDeliveryOver > 0
        ? `, free on groceries over ${money(config.store.freeDeliveryOver)}`
        : ''),
  );
  console.log(`  model         ${config.anthropic.model} (effort: ${config.anthropic.effort})`);
  if (config.enableSimulator) {
    console.log(`  simulator     http://localhost:${config.port}/simulator`);
  }
  console.log(`  webhook       POST /whatsapp/webhook`);
  console.log('');

  if (!config.anthropic.apiKey) {
    console.warn('  ! ANTHROPIC_API_KEY is not set — the agent cannot reply until it is.');
  }
  if (products === 0) {
    console.warn('  ! Catalog is empty. Run: npm run import:catalog -- ./data/sample-products.csv');
  }
  if (missing.length > 0) {
    console.warn(`  ! WhatsApp not configured (${missing.join(', ')}). The simulator still works.`);
  }
  console.log('');

  // THE SHOP'S OWN NUMBER, before the first customer rather than after. The
  // printed QR codes redirect to `wa.me/<this>`, and a sticker goes on a wall
  // before any traffic does, so learning it from inbound messages alone would
  // leave every scan with nowhere to go until somebody typed first.
  void learnOwnNumber().then((number) => {
    const known = number ?? whatsappNumber();
    console.log(
      known
        ? `  this shop is   ${known} — QR codes at ${config.publicBaseUrl || '(no PUBLIC_BASE_URL)'}${QR_PATH}/<code>`
        : `  ! the shop does not know its own WhatsApp number yet, so ${QR_PATH}/<code> has nowhere` +
            ` to send a scan. It is learned from the first inbound message, or set STORE_WHATSAPP_NUMBER.`,
    );
  });
});
