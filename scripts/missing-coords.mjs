// The tariff names that have no coordinate, located from the map.
//
//   node scripts/missing-coords.mjs
//
// A place with no coordinate cannot be measured, and one that cannot be
// measured cannot be priced by distance or hold a street. The second of
// those is what brought this on: re-running the street importer moved 86
// streets to a FARTHER marker, because Berbice was disambiguated into
// `Friendship East Coast` and the rest, the bare names stopped being tariff
// places, and the names that replaced them had no coordinate to put their
// streets on. The streets fell to whichever village was nearest.
//
// Same discipline as scripts/linden-wards.mjs, which is the discipline of
// data/places-by-hand.csv: a coordinate comes from something ON THE MAP or
// it does not get written. Three kinds of evidence, in order of how much
// they are worth:
//
//   1. a place node of its own                     - Klein Pouderoyen
//   2. the PARENT village it is a part of          - Eccles New Scheme
//   3. something named after it                    - Rome Road
//
// Two is weaker than one and perfectly sound here, because every one of
// those pairs is the same fare: Eccles and Eccles New Scheme are both
// $1,200, Hague and Hague Back both $3,500, Meadow Brook and Meadow Brook
// Gardens both $500. The coordinate's job is to put the name in the right
// village, and the matcher only ever asks a question when two candidates
// disagree about the price. It is the same reasoning that let Half Mile,
// Silvertown and Green Valley share one ward boundary in Linden.
//
// Anything with no evidence of any kind is printed and left alone.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { zones } = await import(pathToFileURL(path.resolve('src/zones.ts')).href);

const ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const CACHE = path.resolve('./data/overpass-cache');
const OUT = './data/missing-coords.csv';

async function ask(query, name) {
  const file = path.join(CACHE, name + '.json');
  if (fs.existsSync(file)) {
    const els = JSON.parse(fs.readFileSync(file, 'utf8')).elements ?? [];
    console.log('  ' + name + ': ' + els.length + ' from cache');
    return els;
  }
  let last = '';
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'user-agent': 'village-import/1.0',
        },
        body: new URLSearchParams({ data: query }).toString(),
      });
      if (!res.ok) {
        last = url + ' answered ' + res.status;
        continue;
      }
      const text = await res.text();
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(file, text, 'utf8');
      const els = JSON.parse(text).elements ?? [];
      console.log('  ' + name + ': ' + els.length + ' from ' + new URL(url).host);
      return els;
    } catch (err) {
      last = url + ': ' + String(err);
    }
  }
  throw new Error('no Overpass mirror answered - ' + last);
}

/**
 * Where to look, one box per stretch of road the missing names sit on.
 *
 * Boxes rather than one big one, because a name like Fairfield or Rome
 * occurs more than once in Guyana and the corridor is what tells them
 * apart - the same job the tariff's own corridor column does.
 */
const BOXES = {
  'west-demerara': '6.68,-58.46,6.95,-58.08',
  'east-bank-and-highway': '6.30,-58.34,6.86,-58.08',
  'east-coast': '6.68,-58.12,6.92,-57.82',
};

/**
 * What to search for, and what kind of evidence is acceptable for each.
 *
 * `inside` names the PARENT village when the name is a part of one rather
 * than a place of its own - a housing scheme, a back-dam, a gardens. Written
 * down rather than guessed, because nothing in the string says that New
 * Scheme is in Eccles.
 */
const WANTED = [
  { place: 'Friendship East Coast', box: 'east-coast', match: ['friendship'], prefer: 'place' },
  { place: 'Melanie Damishana', box: 'east-coast', match: ['melanie damisha'], prefer: 'place' },
  { place: 'Fairfield', box: 'east-coast', match: ['fairfield'], prefer: 'place' },
  { place: 'Klien Pouderoyen', box: 'west-demerara', match: ['klein pouderoyen'], prefer: 'place' },
  { place: 'Goed Intent', box: 'west-demerara', match: ['goed intent'], prefer: 'place' },
  { place: 'Meer Zorg', box: 'west-demerara', match: ['meer zorg', 'meerzorg'], prefer: 'place' },
  { place: 'Canal Number One', box: 'west-demerara', match: ['canal no. 1', 'canal no 1', 'canal number one', 'canal #1'] },
  { place: 'Canal Number Two', box: 'west-demerara', match: ['canal no. 2', 'canal no 2', 'canal number two', 'canal #2'] },
  { place: 'Hague Back', box: 'west-demerara', match: ['hague'], inside: 'Hague' },
  { place: 'Rome', box: 'east-bank-and-highway', match: ['rome'] },
  { place: 'Dora', box: 'east-bank-and-highway', match: ['dora'], prefer: 'place' },
  { place: 'Long Creek', box: 'east-bank-and-highway', match: ['long creek'] },
  { place: 'Loo Creek', box: 'east-bank-and-highway', match: ['loo creek'] },
  { place: 'Eccles New Scheme', box: 'east-bank-and-highway', match: ['eccles'], inside: 'Eccles' },
  { place: 'Meadow Brook', box: 'east-bank-and-highway', match: ['meadowbrook', 'meadow brook'], inside: 'Meadow Brook Gardens' },
];

const R = 6371;
const km = (a, b) => {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const l1 = (a.lat * Math.PI) / 180;
  const l2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(l1) * Math.cos(l2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const priced = new Set(zones().map((z) => z.place));
const fetched = new Map();
for (const [name, box] of Object.entries(BOXES)) {
  fetched.set(
    name,
    await ask('[out:json][timeout:300];nwr["name"](' + box + ');out center tags;', 'missing-' + name),
  );
}

/**
 * Whether a map name holds this one as WHOLE WORDS.
 *
 * `includes` is not good enough and the first run proved it: looking for
 * `rome` found Promenade Gardens, the Hydrometeorological Service and a
 * holiday flat called fromeese, and the six of them averaged to a point
 * three kilometres from the one road actually named Rome. It is the same
 * lesson as the address matcher a file away - a word of the name is not the
 * name - and it is worth the four lines here rather than a surprise later.
 */
const holdsWords = (haystack, needle) => {
  const flat = (t) =>
    ' ' +
    t
      .toLowerCase()
      .replace(/[^a-z0-9#. ]/g, ' ')
      .replace(/ +/g, ' ')
      .trim() +
    ' ';
  return flat(haystack).includes(' ' + flat(needle).trim() + ' ');
};

const point = (e) => {
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  return lat === undefined || lon === undefined ? null : { lat, lon };
};

const rows = [];
const nothing = [];
const tooWide = [];

for (const want of WANTED) {
  if (!priced.has(want.place)) {
    console.log('  skipping ' + want.place + ' - not a tariff name any more');
    continue;
  }
  const els = fetched.get(want.box) ?? [];
  const hits = [];
  for (const e of els) {
    const t = e.tags ?? {};
    const name = String(t.name ?? '');
    if (!want.match.some((m) => holdsWords(name, m))) continue;
    // A river, a mine, a forest: named after the place and useless for
    // finding it. The middle of a stream is a point nobody lives at.
    if (t.waterway || t.natural || t.landuse || t.boundary) continue;
    const at = point(e);
    if (!at) continue;
    hits.push({ name, at, isPlace: Boolean(t.place) });
  }
  // A place node of its own beats anything named after it - and it has to BE
  // the name, not merely contain it.
  //
  // Containment found Meer Zorg in "Meten Meer Zorg West", which is a
  // different village on a different coast and $1,400 dearer. That is the
  // exact fault the tariff's own matcher is built to resist, written down in
  // the suite as "the more specific village wins over the better-spelled
  // one", and it would have been handed to it as data. A thing NAMED AFTER a
  // place may contain it - Rome Road, Long Creek Health Centre - because it
  // is not claiming to be the place.
  const flatName = (t) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9#. ]/g, ' ')
      .replace(/ +/g, ' ')
      .trim();
  const asked = want.match.map(flatName);
  const nodes = hits.filter(
    (h) => h.isPlace && (asked.includes(flatName(h.name)) || (want.inside && flatName(h.name) === flatName(want.inside))),
  );
  // And a PARENT village is one node, never an average. Averaging Hague's
  // node with a thing called Hague something-else moved Hague Back 1.6 km
  // out of Hague, which is the opposite of what `inside` is asking for: the
  // whole claim being made is "this name is in that village", so the answer
  // is that village's own point and nothing else.
  const use =
    want.inside && nodes.length > 0
      ? [
          // The village ITSELF before anything merely containing its name.
          // Asking for whole words alone gave Hague Back the node for
          // "Blankenburg-Hague Village District" 3.5 km away, and Eccles New
          // Scheme the "Eccles-Ramsburg Village District" a kilometre off -
          // both of them administrative areas that hold the village rather
          // than the village. An exact name is the village.
          nodes.find((h) => h.name.toLowerCase() === want.inside.toLowerCase()) ??
            nodes.find((h) => holdsWords(h.name, want.inside)) ??
            nodes[0],
        ]
      : nodes.length > 0
        ? nodes
        : want.prefer === 'place'
          ? []
          : hits;
  if (use.length === 0) {
    nothing.push(want.place);
    continue;
  }
  const lat = use.reduce((s, h) => s + h.at.lat, 0) / use.length;
  const lon = use.reduce((s, h) => s + h.at.lon, 0) / use.length;
  const spread = Math.max(...use.map((h) => km({ lat, lon }, h.at)));
  // Two kilometres is the limit, because COAST_KM - the reach the street
  // importer gives a village off the coast - is three. Evidence spread wider
  // than that is not describing a point at all: Canal Number One is a POLDER,
  // a six-kilometre strip, and its three Canal #1 Polder road segments
  // average to somewhere 3.3 km from each end. A coordinate that wrong files
  // streets in the wrong village, which is the fault this script exists to
  // undo. It keeps its hand-written fare - the same $4,500 as Canal Number
  // Two - and simply holds no streets until the map says more.
  if (spread > 2) {
    tooWide.push(want.place + ' (' + spread.toFixed(2) + ' km across ' + use.length + ' features)');
    continue;
  }
  const kind = nodes.length > 0 ? (want.inside ? 'inside ' + want.inside : 'its own place node') : 'named after it';
  rows.push({
    place: want.place,
    lat: lat.toFixed(4),
    lon: lon.toFixed(4),
    kind,
    spread: spread.toFixed(2),
    source: (use.length === 1 ? '' : 'mean of ') + use.map((h) => h.name).join(', '),
  });
  console.log(
    '  ' +
      want.place.padEnd(24) +
      String(use.length).padStart(2) +
      ' ' +
      kind.padEnd(22) +
      lat.toFixed(4) +
      ' ' +
      lon.toFixed(4) +
      '  spread ' +
      spread.toFixed(2) +
      ' km',
  );
}

if (tooWide.length > 0) {
  console.log('');
  console.log('  evidence too spread out to be a point, so no row is written:');
  for (const t of tooWide) console.log('    ' + t);
}

if (nothing.length > 0) {
  console.log('');
  console.log('  nothing on the map names these, so no row is written:');
  for (const n of nothing) console.log('    ' + n);
}

const head = [
  '# Tariff names located by scripts/missing-coords.mjs.',
  '#',
  '# `kind` says what the coordinate actually is. "its own place node" is a',
  '# node for this name. "inside X" is the PARENT village, used where the name',
  '# is a part of one rather than a place of its own - sound only because each',
  '# such pair is the same fare, so nothing can be mispriced by it. "named',
  '# after it" is a road or a building carrying the name.',
  '#',
  '# `spread_km` is how far the furthest piece of evidence sits from the figure.',
  'place,lat,lon,kind,spread_km,source',
];
fs.writeFileSync(
  path.resolve(OUT),
  head
    .concat(rows.map((r) => [r.place, r.lat, r.lon, r.kind, r.spread, '"' + r.source.replace(/"/g, "'") + '"'].join(',')))
    .join('\n') + '\n',
  'utf8',
);
console.log('');
console.log(
  rows.length +
    ' located, ' +
    (nothing.length + tooWide.length) +
    ' left alone, written to ' +
    OUT,
);
