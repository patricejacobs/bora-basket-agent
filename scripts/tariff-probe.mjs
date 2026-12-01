// Every answer the tariff gives, to a file, so a tariff edit can be compared
// before and after. Moving Free and Easy's BAND while its row sat under the
// West Bank heading sent Vreed-en-Hoop -> Parika from $3,400 to $4,000,
// because the corridor is the heading and not the band. That was caught by
// the suite; this catches the same class without waiting for a test to exist.
//
//   node scripts/tariff-probe.mjs before.txt
//   ... edit the tariff, npm run streets ...
//   node scripts/tariff-probe.mjs after.txt
//   diff before.txt after.txt
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const src = (f) => pathToFileURL(resolve('src', f)).href;
const { tariff, fareBetween } = await import(src('zones.ts'));
const { priceableEnd, taxiFare } = await import(src('taxi.ts'));
const { landmarkNames, landmarkAsAName } = await import(src('landmark-memory.ts'));

const out = [];
const places = tariff().map((z) => z.place);

// 1. Every place's own fee, corridor and band.
for (const z of tariff()) {
  out.push(`FEE    ${z.place}\t${z.fee}\t${z.corridor}\t${z.stretch}`);
}

// 2. Every trip from a handful of real origins to every place. This is the
//    part that catches a corridor change: a fare out of Georgetown is a
//    difference, and a fare across two corridors is a sum through town.
for (const from of ['Stabroek', 'Vreed-en-Hoop', 'Diamond', 'Mon Repos', 'Parika', 'New Amsterdam']) {
  for (const to of places) {
    const q = fareBetween(from, to);
    out.push(`TRIP   ${from} -> ${to}\t${q ? q.fee : ''}`);
  }
}

// 3. And every landmark's priced end, which is what a passenger's words
//    actually reach.
for (const key of landmarkNames()) {
  const name = landmarkAsAName(key);
  const end = priceableEnd(name, null).place;
  const q = taxiFare('Stabroek', end);
  out.push(`MARK   ${key}\t${end}\t${q ? q.fee : ''}`);
}

const where = process.argv[2];
if (!where) {
  console.error('Give an output file.');
  process.exit(1);
}
fs.writeFileSync(where, out.join('\n') + '\n', 'utf8');
console.log(out.length + ' answers written to ' + where);
