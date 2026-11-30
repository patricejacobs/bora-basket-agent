// Names for the unfinished splits, proposed from the nearest PRICED place.
//
//   node scripts/name-splits.mjs
//
// `scripts/splits.mjs` finds the live mispricings and deliberately proposes
// no names, because the thing a name needs — which stretch of road the place
// is on — is what the shop could not say. Its own header explains why the
// obvious sources all fail: the corridor column reads "East Coast Demerara"
// for every generated Berbice row, the distance bands have been wrong before,
// and the survey tiles overlap across the whole of Berbice.
//
// None of those is the map. This asks the only question that can be answered
// from coordinates: WHICH PRICED PLACE IS NEAREST, and what stretch is that
// one on? A hamlet 1.4 km from Bush Lot West Coast Berbice is on the West
// Coast of Berbice, whatever rectangle it was surveyed in.
//
// It proposes. It applies nothing, and it prints its own confidence — the
// distance to that neighbour — so a proposal resting on a neighbour 20 km
// away can be refused by a person rather than trusted by a script.
//
// AND A NAME IS NOT WHAT MOST OF THEM NEED. Measured afterwards: of the 27,
// seventeen already have their Berbice row, because the hand-written tariff
// holds the bare name and the generator qualified them long ago. For those
// the mispricing is the BARE row at the other end — see the note in
// src/two-places.ts and scripts/split-traffic.mjs, which counts whose fare
// each bare name is protecting.
//
// What this is still for: working out, from coordinates alone, which stretch
// of road a node is on. Nothing else in the shop can say — the corridor
// column reads "East Coast Demerara" for every generated Berbice row and the
// survey tiles overlap — and every one of these decisions needs it.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const NL = String.fromCharCode(10);
const mod = (p) => import(pathToFileURL(resolve(process.cwd(), p)).href);
const { tariff, plain, stretchOfBand } = await mod('src/zones.ts');
const { coordsFor, straightKm } = await mod('src/place-coords.ts');

// The shop's own haversine, and its own shape for a point.
//
// A copy of the formula here read `.lat` and `.lon`; a Point is
// `{ latitude, longitude }`. Every distance came out NaN, the sort did
// nothing, and all 27 proposals were named after whichever place happened to
// be first in an unsorted list - "Queenstown Georgetown", "Bel Air
// Georgetown", confidently and uniformly wrong. A script that cannot measure
// should say so, not answer anyway.
const km = (a, b) => straightKm(a, b);

// Every priced place that has a coordinate, with the stretch it sits on.
const located = [];
for (const z of tariff()) {
  const at = coordsFor(z.place);
  if (!at) continue;
  located.push({ place: z.place, stretch: stretchOfBand(z.zone), at });
}
const taken = new Set(tariff().map((z) => plain(z.place)));

const rows = fs
  .readFileSync('data/unfinished-splits.csv', 'utf8')
  .split(/\r?\n/)
  .filter((l) => l && !l.startsWith('#') && !l.startsWith('node,'));

const out = [];
for (const line of rows) {
  const [node, lat, lon, streets, quotedAs, fee, kmAway] = line.split(',');
  const at = { latitude: Number(lat), longitude: Number(lon) };
  if (!node || !Number.isFinite(at.latitude) || !Number.isFinite(at.longitude)) continue;

  // The nearest priced place, and the three nearest for a person to read.
  const near = located
    .map((p) => ({ ...p, km: km(at, p.at) }))
    .filter((p) => Number.isFinite(p.km))
    .sort((a, b) => a.km - b.km)
    .slice(0, 3);

  const first = near[0];
  const proposed = first?.stretch ? `${node} ${first.stretch}` : '';
  const clash = proposed && taken.has(plain(proposed));

  out.push({
    node,
    at,
    streets: Number(streets) || 0,
    quotedAs,
    fee: Number(fee) || 0,
    kmAway: Number(kmAway) || 0,
    proposed,
    clash,
    near,
  });
}

// A measurement that produced nothing is a fault, not an answer.
if (out.length > 0 && out.every((r) => r.near.length === 0)) {
  console.error('Not one node could be measured against a priced place. Refusing to propose.');
  process.exit(1);
}

// Worst first: the most streets near a node is the most people standing on it.
out.sort((a, b) => b.streets - a.streets);

const clean = [];
const doubtful = [];
for (const r of out) {
  // A neighbour further than this is not evidence of which road anything is
  // on - it is just the closest the tariff happens to come.
  const SURE_KM = 8;
  if (!r.proposed || r.clash || !r.near[0] || r.near[0].km > SURE_KM) doubtful.push(r);
  else clean.push(r);
}

const say = (r) => {
  console.log(
    `${r.node.padEnd(16)}${String(r.streets).padStart(3)} st  ` +
      `quoted ${('$' + r.fee).padEnd(8)}(${r.kmAway} km off)  ->  ` +
      (r.proposed || '(no stretch)') +
      (r.clash ? '   <-- NAME ALREADY TAKEN' : ''),
  );
  for (const n of r.near) {
    console.log(`      ${n.km.toFixed(1).padStart(6)} km  ${n.place.padEnd(30)} ${n.stretch}`);
  }
};

console.log(`${clean.length} proposed from a neighbour inside 8 km:`);
console.log('');
for (const r of clean) say(r);
console.log('');
console.log(`${doubtful.length} NOT proposed - a person has to decide:`);
console.log('');
for (const r of doubtful) say(r);

fs.writeFileSync(
  'data/split-names.csv',
  [
    '# Proposed names for the unfinished splits, from the nearest PRICED place.',
    '# Written by scripts/name-splits.mjs. Nothing is applied by it.',
    '#',
    '# sure_km is the distance to the neighbour the stretch was taken from, so',
    '# a proposal resting on one 20 km away can be refused rather than trusted.',
    'node,lat,lon,streets_near,quoted_as,quoted_fee,proposed,from_neighbour,sure_km',
    ...clean.map(
      (r) =>
        `${r.node},${r.at.latitude},${r.at.longitude},${r.streets},${r.quotedAs},${r.fee},` +
        `${r.proposed},${r.near[0].place},${r.near[0].km.toFixed(2)}`,
    ),
  ].join(NL) + NL,
  'utf8',
);
console.log('');
console.log('Proposals in data/split-names.csv. Nothing applied.');
