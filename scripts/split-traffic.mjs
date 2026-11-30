// Whose fare a shared name protects today, and whose it loses.
//
//   node scripts/split-traffic.mjs
//
// The remaining splits are not fixed by naming a generated village: all of
// them already have their Berbice row. The bare name is the problem, and it
// sits in the HAND-WRITTEN part of the tariff, pointing at the Demerara
// place. A passenger at the Berbice one types it, matches that row exactly,
// and is quoted the wrong fare.
//
// The fix is to qualify the hand-written row too, so no bare name exists and
// the matcher asks — which is how Golden Grove and Java already behave. But
// that taxes whoever types the name TODAY, and whether it is worth it depends
// on which side the people are.
//
// So this counts them, using the only proxy the shop has: how many named
// streets the map puts in each place. It decides nothing.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const NL = String.fromCharCode(10);
const src = (f) => pathToFileURL(resolve('src', f)).href;
const { tariff, plain, stretchOfBand } = await import(src('zones.ts'));

// Streets per tariff place, from the map import.
const streets = new Map();
for (const line of fs.readFileSync('data/streets.csv', 'utf8').split(/\r?\n/).slice(1)) {
  const place = (line.split(',')[1] ?? '').trim();
  if (!place) continue;
  streets.set(place, (streets.get(place) ?? 0) + 1);
}

const splits = fs
  .readFileSync('data/unfinished-splits.csv', 'utf8')
  .split(/\r?\n/)
  .filter((l) => l && !l.startsWith('#') && !l.startsWith('node,'))
  .map((l) => {
    const [node, lat, lon, near, quotedAs, fee, km] = l.split(',');
    return { node, near: Number(near) || 0, quotedAs, fee: Number(fee) || 0, km: Number(km) || 0 };
  });

const rows = [];
const seen = new Set();
for (const s of splits) {
  if (seen.has(s.node)) continue;
  seen.add(s.node);

  // The bare row, which is the one that would have to be qualified.
  const bare = tariff().find((z) => plain(z.place) === plain(s.node));
  if (!bare) continue;

  // And the qualified rows that already exist for the same name.
  const family = tariff().filter(
    (z) => plain(z.place) !== plain(s.node) && plain(z.place).startsWith(plain(s.node) + ' '),
  );

  rows.push({
    name: s.node,
    bareStretch: stretchOfBand(bare.zone),
    bareFee: bare.fee,
    bareStreets: streets.get(bare.place) ?? 0,
    otherStreets: s.near,
    otherFee: s.fee,
    otherKm: s.km,
    family: family.map((z) => z.place),
  });
}

// The clearest cases first: the biggest imbalance either way.
rows.sort((a, b) => b.otherStreets - a.otherStreets);

console.log(
  'name'.padEnd(16) +
    'the bare row today'.padEnd(30) +
    'streets'.padStart(8) +
    '   |  ' +
    'streets'.padStart(8) +
    '  the other place',
);
console.log('-'.repeat(100));
for (const r of rows) {
  console.log(
    r.name.padEnd(16) +
      `${r.bareStretch} $${r.bareFee}`.padEnd(30) +
      String(r.bareStreets).padStart(8) +
      '   |  ' +
      String(r.otherStreets).padStart(8) +
      `  quoted $${r.otherFee}, ${r.otherKm} km off` +
      (r.family.length ? `  (has ${r.family.join(', ')})` : '  (NO row of its own yet)'),
  );
}

console.log('');
console.log('A name where the right-hand count is the larger is one the bare row is');
console.log('costing more than it saves. Where the left is far larger, asking everybody');
console.log('is the wrong trade and the bare row should stay.');
