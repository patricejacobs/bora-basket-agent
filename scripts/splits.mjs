// The tariff names that mean two places and only hold one of them.
//
//   node scripts/splits.mjs
//
// These are not missing villages. They are LIVE MISPRICINGS: the tariff has
// the name, so a customer at the other place is quoted the fare of the one
// the tariff happens to carry, confidently and with nothing in the exchange
// to show it.
//
//   a passenger at Hermitage on the Linden highway, 19 km out, is quoted
//   $10,800 - the fare for the Hermitage in Canje, 91 km away
//
//   a passenger at Kitty in Berbice, 90 km out, is quoted $500 - the fare
//   for Kitty in Georgetown
//
// Both directions, and the second is the shop's own money.
//
// Writes data/unfinished-splits.csv. Naming them is NOT mechanical and this
// script deliberately proposes no names - see the file's own header for why.
import fs from 'node:fs';

const NEWLINE = String.fromCharCode(10);
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const mod = (p) => import(pathToFileURL(resolve(process.cwd(), p)).href);
const { tariffNameFor, familyFor } = await mod('src/marker-name.ts');
const { tariff, plain } = await mod('src/zones.ts');
const { coordsFor } = await mod('src/place-coords.ts');

const TILES = {
  georgetown: 0.6,
  'east-bank-demerara': 3,
  'east-coast-demerara': 3,
  'west-bank-and-west-coast': 3,
  'east-bank-essequibo': 3,
  linden: 1.5,
  'west-coast-berbice': 3,
  'new-amsterdam-and-canje': 1.5,
  corentyne: 3,
};
const km = (a, b) => {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const l1 = (a.lat * Math.PI) / 180;
  const l2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(l1) * Math.cos(l2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const load = (f) => {
  try {
    return JSON.parse(fs.readFileSync(`data/overpass-cache/${f}.json`, 'utf8')).elements ?? [];
  } catch {
    return [];
  }
};
const at = (e) => {
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  return lat === undefined || lon === undefined ? null : { lat, lon };
};

const ways = new Map();
for (const t of Object.keys(TILES)) {
  ways.set(
    t,
    load(`${t}-streets`)
      .map((e) => ({ n: String(e.tags?.name ?? '').toLowerCase(), p: at(e) }))
      .filter((w) => w.n && w.p),
  );
}

// The same question the street importer asks, answered by the same code: a
// second copy of this rule would drift, and a rule about which village is
// which is not a rule to have two of.
const familyOf = (name) => familyFor(name);

const found = new Map();
for (const [t, reach] of Object.entries(TILES)) {
  for (const e of load(`${t}-places`)) {
    const name = e.tags?.name?.trim();
    const p = at(e);
    if (!name || !p) continue;
    if (p.lon > -57.05) continue; // Suriname
    if (tariffNameFor(name, p) !== null) continue;
    const fam = familyOf(name);
    if (fam.length === 0) continue; // never heard of: a different job
    const key = `${name}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`;
    const streets = new Set((ways.get(t) ?? []).filter((w) => km(w.p, p) <= reach).map((w) => w.n)).size;
    const was = found.get(key);
    if (was && was.streets >= streets) continue;
    found.set(key, { name, p, tile: t, kind: e.tags.place ?? '', streets, fam });
  }
}

const rows = [...found.values()].sort((a, b) => b.streets - a.streets);
const lines = [
  '# Tariff names that mean two places and hold one, found by scripts/splits.mjs.',
  '#',
  '# Each row is a map node the tariff has a name for and a fare for - somewhere',
  '# else. A customer standing there is quoted the fare for that other place.',
  '#',
  '# NO NAMES ARE PROPOSED HERE, and that is the finding. Qualifying a name needs',
  '# to know which stretch of road the node is on, and nothing in the shop can say:',
  '# the corridor column of the tariff reads "East Coast Demerara" for every',
  '# generated Berbice row, the distance bands are already recorded as getting it',
  '# wrong (Canje once ran to 118 km and named the Corentyne Adventure "Adventure',
  '# Canje"), and the Overpass survey tiles overlap across the whole of Berbice.',
  '#',
  '# Three pairs also want one name between two villages - two Adventures, two',
  '# Hopetowns, two Bel Airs - which the tariff has solved before only with a',
  '# number, as in No. 69 Friendship.',
  '#',
  '# quoted_fee is what a customer standing at lat,lon is told today.',
  'node,lat,lon,streets_near,quoted_as,quoted_fee,km_to_that_place',
];
for (const r of rows) {
  const near = r.fam
    .map((zz) => {
      const c = coordsFor(zz.place);
      return { place: zz.place, fee: zz.fee, km: c ? km(r.p, { lat: c.latitude, lon: c.longitude }) : null };
    })
    .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9))[0];
  lines.push(
    [
      r.name,
      r.p.lat.toFixed(4),
      r.p.lon.toFixed(4),
      r.streets,
      near ? near.place : '',
      near ? near.fee : '',
      near && near.km !== null ? near.km.toFixed(0) : '',
    ].join(','),
  );
}
fs.writeFileSync('data/unfinished-splits.csv', lines.join(NEWLINE) + NEWLINE, 'utf8');

console.log(`${rows.length} unfinished splits: a name the tariff holds, at a place it does not`);
console.log('');
for (const r of rows) {
  const near = r.fam
    .map((z) => {
      const c = coordsFor(z.place);
      return { place: z.place, fee: z.fee, km: c ? km(r.p, { lat: c.latitude, lon: c.longitude }) : null };
    })
    .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
  console.log(
    `${r.name.padEnd(22)}${String(r.streets).padStart(3)} st  ${r.kind.padEnd(13)}${r.p.lat.toFixed(4)} ${r.p.lon.toFixed(4)}  ${r.tile}`,
  );
  for (const n of near.slice(0, 3)) {
    console.log(`     tariff has  ${n.place.padEnd(30)}$${String(n.fee).padEnd(7)}${n.km === null ? 'no coord' : n.km.toFixed(0) + ' km away'}`);
  }
}
console.log('');
const byTile = new Map();
for (const r of rows) byTile.set(r.tile, (byTile.get(r.tile) ?? 0) + 1);
console.log('by tile: ' + [...byTile].map(([t, n]) => `${t} ${n}`).join(', '));
