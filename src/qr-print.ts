/**
 * `npm run qr` — a QR code for every restaurant the shop represents.
 *
 * Writes one SVG per outlet into `data/qr/`, prints the link each one holds,
 * and reads every code back through the decoder before saying it is done. A
 * code that does not decode is not written: a sticker is printed once and
 * goes on a wall, so the last moment to catch a bad one is here.
 *
 *   npm run qr                 every restaurant
 *   npm run qr -- TOG          just that one
 *   npm run qr -- PATRON TOG   the code for the tables at that restaurant:
 *                              one tap, a taxi, and nothing else. It carries
 *                              the restaurant's name and its coordinates,
 *                              both read out of the shop's own book
 *   npm run qr -- TAXI <place> --at 6.8124,-58.1591
 *                              the same code for a location the books have
 *                              never held — a kiosk, a yard, a restaurant
 *                              opening on Monday
 *   npm run qr -- TAXI stabroek market     a taxi code for one place
 *   npm run qr -- HERE stabroek market     a code that asks: taxi or delivery
 *   npm run qr -- HERE a taste of guyana   the same code on a kitchen's wall,
 *                                          where Delivery means "an order to
 *                                          collect" and names that kitchen
 *   npm run qr -- PARCEL                   a parcel code with no fixed home
 *   npm run qr -- --all        groceries as well as restaurants
 *   npm run qr -- --base https://example.com
 *
 * `--base` is for printing before the service is deployed anywhere. Normally
 * the address comes from `PUBLIC_BASE_URL`, which Render fills in by itself.
 */

import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import * as repo from './db/repo.ts';
import { encodeQr, decodeQr, qrSvg, qrText } from './qr.ts';
import {
  qrLinkFor, qrMessageFor, waLinkFor, isServiceCode, isHereCode, serviceLinkFor,
  serviceMessageFor, hereMessageFor, placeSlug, placeFromSlug, HERE_CODE,
  SERVICE_CODES, isPointsCode, pointsMessageFor, POINTS_CODE, type ServiceCode,
} from './outlet-qr.ts';
import {
  pinFromText, patronTaxiMessage, patronPlaceWords, nameFromSlug, type Pin,
} from './patron-taxi.ts';
import { learnOwnNumber } from './channels/whatsapp-send.ts';

const args = process.argv.slice(2);
const wantAll = args.includes('--all');
const show = args.includes('--show');
const baseAt = args.indexOf('--base');
const base = baseAt >= 0 ? (args[baseAt + 1] ?? '') : config.publicBaseUrl;
// THE COORDINATE A PATRON'S TAXI CODE CARRIES. `PATRON <code>` reads it out
// of the shop's own book, which is the form to use for a restaurant on file -
// nobody should be typing coordinates for a place the shop already knows. The
// flag is for a location the books have never held, which is the one thing
// the coordinates make possible.
const atAt = args.indexOf('--at');
const atText = atAt >= 0 ? (args[atAt + 1] ?? '') : '';
// BY POSITION, NOT BY VALUE, and the difference was a real fault. This read
// `a !== args[baseAt + 1]`, and `indexOf` returns -1 when the flag is absent,
// so `args[0]` was compared against - which is the FIRST POSITIONAL ARGUMENT.
// `npm run qr -- TOG` dropped TOG from the list and printed every restaurant
// instead of the one asked for; it only ever looked right because the shop
// always passes `--base`.
const taken = new Set<number>();
for (const at of [baseAt, atAt]) {
  if (at >= 0) {
    taken.add(at);
    taken.add(at + 1);
  }
}
const only = args.filter((a, i) => !a.startsWith('--') && !taken.has(i));

if (!base) {
  console.error(
    'No address to put in the codes. Set PUBLIC_BASE_URL, or pass --base https://your-host',
  );
  process.exit(1);
}

// A PLACED CODE, which is not a shop's.
//
// `/r/TAXI/<place>`, `/r/PARCEL/<place>` and `/r/HERE/<place>` have been
// served for as long as the routes have existed and nothing could print one.
// The one on the wall at Stabroek Market was made by hand, outside this
// script and outside its read-back check - which is the one check that
// matters, because a sticker is printed once and goes on a wall.
// A PATRON'S TAXI CODE FOR A RESTAURANT ON FILE.
//
// `PATRON TOG` and not `TAXI a taste of guyana ... --at 6.8124,-58.1591`.
// Both print the same square, and only one of them can be typed wrongly. The
// shop's own book holds this restaurant's name and its pin; a person at a
// keyboard copying six decimal places off a screen is the step to remove.
const PATRON = 'PATRON';
const wantsPatron = only.length > 0 && only[0]!.toUpperCase() === PATRON;
let patronPlace = '';
let patronPin: Pin | null = null;
if (wantsPatron) {
  const wanted = only.slice(1).join(' ').trim();
  const shop = repo
    .listOutlets()
    .find(
      (o) =>
        o.code.toUpperCase() === wanted.toUpperCase() ||
        o.name.toLowerCase() === wanted.toLowerCase(),
    );
  if (!shop) {
    console.error(
      `No outlet on file is called ${JSON.stringify(wanted)}.\n` +
        `  \`PATRON <code>\` prints the taxi code for a restaurant the shop already holds.\n` +
        `  For a location it does not, name the place and pass its pin:\n` +
        `    npm run qr -- TAXI <the place> --at 6.8124,-58.1591`,
    );
    process.exit(1);
  }
  if (shop.pickupLat === null || shop.pickupLng === null) {
    console.error(
      `${shop.name} has no pin in the shop's book, and a patron's taxi code is the pin.\n` +
        `  Its NAME prices nowhere — that is the whole fault this code was built for — so\n` +
        `  without coordinates there is nothing to print. Add the pin, or pass one:\n` +
        `    npm run qr -- TAXI ${shop.name} --at 6.8124,-58.1591`,
    );
    process.exit(1);
  }
  patronPlace = shop.name;
  patronPin = { latitude: shop.pickupLat, longitude: shop.pickupLng };
}

const placed =
  wantsPatron ||
  (only.length > 0 &&
    (isServiceCode(only[0]!) || isHereCode(only[0]!) || isPointsCode(only[0]!)));
const outlets = repo
  .listOutlets()
  .filter((o) => (wantAll ? true : o.kind === 'restaurant'))
  .filter((o) => (only.length === 0 ? true : only.some((c) => c.toUpperCase() === o.code.toUpperCase())));

if (outlets.length === 0 && !placed) {
  console.error(
    only.length > 0
      ? `No outlet matches ${only.join(', ')}.`
      : 'No restaurants on file. `npm run qr -- --all` includes groceries.',
  );
  process.exit(1);
}

const dir = path.resolve('./data/qr');
fs.mkdirSync(dir, { recursive: true });

// ASKED FOR, not only waited for. Whoever is printing stickers is exactly the
// person who wants to see where a scan will actually land, and the shop's own
// number is one read away with the token it already sends messages on.
await learnOwnNumber();
const number = repo.whatsappNumber();
console.log(`Address in the codes: ${base.replace(/\/+$/, '')}`);
console.log(
  number
    ? `The shop's own WhatsApp number: ${number}`
    : `The shop does not know its own WhatsApp number yet — it is learned from the first\n` +
      `  inbound message, or set STORE_WHATSAPP_NUMBER. The CODES ARE STILL FINAL: the\n` +
      `  number lives behind the redirect, not in the printed square.`,
);
console.log('');

if (placed) {
  const code = wantsPatron ? 'TAXI' : only[0]!.toUpperCase();
  const said = wantsPatron ? patronPlace : only.slice(1).join(' ').trim();
  const slug = placeSlug(said);

  // THE PIN, WHICH DECIDES WHAT KIND OF CODE THIS IS. With one, a taxi code
  // is a patron's: it places them by coordinate and so may carry a place no
  // book holds. Without one, nothing about the other printed forms changes.
  const pin = patronPin ?? (atText ? pinFromText(atText) : null);
  if (atText && !pin) {
    console.error(
      `${JSON.stringify(atText)} is not a coordinate inside Guyana.\n` +
        `  Write it as \`--at 6.8124,-58.1591\` — latitude first, longitude second and\n` +
        `  negative. A swapped pair and a dropped minus are the two ways this goes wrong,\n` +
        `  and both of them put the car in another ocean. Nothing written.`,
    );
    process.exit(1);
  }
  // ONLY A TAXI CODE, AND THE TEST IS THE CODE ITSELF.
  //
  // This read `!isServiceCode(code)` and PARCEL is a service code, so
  // `PARCEL <place> --at <pin>` printed a square holding
  // `/r/PARCEL/<place>/<pin>` under the words "I require a taxi please." The
  // redirect reads the pin only for TAXI, so the sticker would have written
  // the PARCEL sentence instead - a printed code saying one thing and doing
  // another, which is the one fault a sticker cannot be called back for.
  if (pin && code !== 'TAXI') {
    console.error(
      `Only a TAXI code carries a coordinate, and this one is ${code}.\n` +
        `  A parcel's pickup gets its pin from the sender, and a place-only code does not\n` +
        `  yet know which end anything is. Nothing written.`,
    );
    process.exit(1);
  }

  const place = slug ? placeFromSlug(slug) : '';

  // A PLACE NOBODY KNOWS IS NOT PRINTED - UNLESS THE CODE CARRIES ITS PIN.
  //
  // The route forgives an unknown place, because a sticker already on a wall
  // must still open a conversation - but there is no reason to put one on
  // paper, and every reason to say which books were searched.
  //
  // A PATRON'S CODE IS THE EXCEPTION AND IS THE POINT OF IT. Its place is
  // read back out of a book where a book has it, and where none does the pin
  // still places the patron - so a kiosk, a yard or a new restaurant nobody
  // has written down yet can have a code that works on the day it opens.
  if (said && !place && !pin) {
    console.error(
      `No place in the tariff, the landmark book or the shop's own book is spelled ${JSON.stringify(said)}.\n` +
        `  A printed code can only carry a place the books hold, because the words it writes\n` +
        `  are read back out of them. Nothing written.\n` +
        `  A TAXI code may carry a place no book holds, if you give it the coordinates:\n` +
        `    npm run qr -- TAXI ${said} --at 6.8124,-58.1591`,
    );
    process.exit(1);
  }

  // The printed spelling where no book holds it, which is the only time the
  // words are not a book's. `nameFromSlug` says what that costs.
  const named = place || (pin ? nameFromSlug(slug) : '');

  // A POINTS code carries no place at all - it is stuck to a bag, not a wall -
  // so it is the shortest code this shop prints, which is the one printed
  // smallest.
  const link = isPointsCode(code)
    ? serviceLinkFor(POINTS_CODE, '', base)
    : isHereCode(code)
      ? serviceLinkFor(HERE_CODE, named, base)
      : serviceLinkFor(code as ServiceCode, named, base, pin);
  const qr = encodeQr(link);
  const back = decodeQr(qr.modules);
  if (back.text !== link) {
    console.error(`  ${code}: FAILED to decode back to its own link — not written.`);
    console.error(`    wanted ${link}`);
    console.error(`    got    ${back.text}`);
    process.exit(1);
  }

  const words = isPointsCode(code)
    ? pointsMessageFor()
    : isHereCode(code)
      ? hereMessageFor(named)
      : pin
        ? patronTaxiMessage(patronPlaceWords(named, pin))
        : serviceMessageFor(code as ServiceCode, named);
  const label = named ? `${pin ? 'PATRON TAXI' : code} — ${named}` : code;
  const file = path.join(
    dir,
    `${pin ? 'patron-taxi' : code.toLowerCase()}${slug ? `-${slug}` : ''}.svg`,
  );
  fs.writeFileSync(file, qrSvg(qr, { moduleSize: 8, label }), 'utf8');

  console.log(`  ${label}`);
  console.log(`    the code holds   ${link}`);
  console.log(
    `    which sends them ${number ? `https://wa.me/${number}${words ? `?text=${encodeURIComponent(words)}` : ''}` : '(nowhere yet — no number)'}`,
  );
  console.log(
    `    their message    ${words ? JSON.stringify(words) : '(none — the welcome screen, which asks)'}`,
  );
  console.log(`    version ${qr.version}, ${qr.size}x${qr.size} modules, read back ok`);
  console.log(`    written to       ${path.relative(process.cwd(), file)}`);
  console.log('');
  if (show) console.log(qrText(qr));
  console.log(`1 code written to ${path.relative(process.cwd(), dir)}.`);
  console.log(
    'Print at 30 mm across or more. The white border is part of the code — do not trim it off.',
  );
  process.exit(process.exitCode ?? 0);
}

let written = 0;
for (const outlet of outlets) {
  const link = qrLinkFor(outlet, base);
  const qr = encodeQr(link);

  // READ BACK BEFORE IT IS WRITTEN. The encoder is this project's own, and
  // the one thing worse than no QR code is a printed one that does not scan.
  const back = decodeQr(qr.modules);
  if (back.text !== link) {
    console.error(`  ${outlet.code}: FAILED to decode back to its own link — not written.`);
    console.error(`    wanted ${link}`);
    console.error(`    got    ${back.text}`);
    process.exitCode = 1;
    continue;
  }

  const file = path.join(dir, `${outlet.code.toLowerCase()}.svg`);
  fs.writeFileSync(file, qrSvg(qr, { moduleSize: 8, label: outlet.name }), 'utf8');
  written += 1;

  console.log(`  ${outlet.name}  [${outlet.code}]`);
  console.log(`    the code holds   ${link}`);
  console.log(`    which sends them ${waLinkFor(outlet, number) ?? '(nowhere yet — no number)'}`);
  console.log(`    their message    ${JSON.stringify(qrMessageFor(outlet))}`);
  console.log(`    version ${qr.version}, ${qr.size}x${qr.size} modules, read back ok`);
  console.log(`    written to       ${path.relative(process.cwd(), file)}`);
  console.log('');
  if (show) console.log(qrText(qr));
}

console.log(`${written} code(s) written to ${path.relative(process.cwd(), dir)}.`);
console.log(
  'Print at 30 mm across or more. The white border is part of the code — do not trim it off.',
);
