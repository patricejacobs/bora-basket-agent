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
  SERVICE_CODES, type ServiceCode,
} from './outlet-qr.ts';
import { learnOwnNumber } from './channels/whatsapp-send.ts';

const args = process.argv.slice(2);
const wantAll = args.includes('--all');
const show = args.includes('--show');
const baseAt = args.indexOf('--base');
const base = baseAt >= 0 ? (args[baseAt + 1] ?? '') : config.publicBaseUrl;
const only = args.filter((a) => !a.startsWith('--') && a !== args[baseAt + 1]);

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
const placed = only.length > 0 && (isServiceCode(only[0]!) || isHereCode(only[0]!));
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
  const code = only[0]!.toUpperCase();
  const said = only.slice(1).join(' ').trim();
  const slug = placeSlug(said);
  const place = slug ? placeFromSlug(slug) : '';

  // A PLACE NOBODY KNOWS IS NOT PRINTED. The route forgives one, because a
  // sticker already on a wall must still open a conversation - but there is
  // no reason to put one on paper, and every reason to say which books were
  // searched. Nothing is written in this case.
  if (said && !place) {
    console.error(
      `No place in the tariff, the landmark book or the shop's own book is spelled ${JSON.stringify(said)}.\n` +
        `  A printed code can only carry a place the books hold, because the words it writes\n` +
        `  are read back out of them. Nothing written.`,
    );
    process.exit(1);
  }

  const link = isHereCode(code)
    ? serviceLinkFor(HERE_CODE, place, base)
    : serviceLinkFor(code as ServiceCode, place, base);
  const qr = encodeQr(link);
  const back = decodeQr(qr.modules);
  if (back.text !== link) {
    console.error(`  ${code}: FAILED to decode back to its own link — not written.`);
    console.error(`    wanted ${link}`);
    console.error(`    got    ${back.text}`);
    process.exit(1);
  }

  const words = isHereCode(code)
    ? hereMessageFor(place)
    : serviceMessageFor(code as ServiceCode, place);
  const label = place ? `${code} — ${place}` : code;
  const file = path.join(dir, `${code.toLowerCase()}${slug ? `-${slug}` : ''}.svg`);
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
