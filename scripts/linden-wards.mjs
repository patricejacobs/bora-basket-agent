// Linden's own wards, from the map rather than from memory.
//
// The corridor survey (`npm run linden`) reads PLACE NODES and keeps what is
// near the through road. Linden has seven place nodes in OpenStreetMap and
// its wards are not among them, so the town arrived as nine names - and
// Christianburg, one of the three townships Linden is made of, did not
// arrive at all. A customer in Christianburg was answered with "the base has
// no record of it".
//
// What the map does hold is two other kinds of evidence:
//
//   - Linden's OWN WARD BOUNDARIES, as admin_level=8 administrative
//     relations: "Christianburg - Victory Valley - Wismar Hill", "Silvertown
//     - Green Valley - Half Mile", "Retrieve - Kara Kara". These are the
//     town's constituencies, several wards to a boundary, and they are the
//     best answer to whether a ward is real and roughly where.
//   - THINGS NAMED AFTER a ward: One Mile Primary School, Watooka Day
//     Primary School, Bamia Health Centre, Wismar - Christianburg Secondary
//     School. A school called One Mile Primary is evidence of where One Mile
//     is, and a far tighter point than a constituency covering three wards.
//
// So a named feature wins and the boundary is the fallback, which is the
// same reasoning that gave Wisroc and Blueberry Hill their coordinates in
// data/places-by-hand.csv, and Moblissa its distance before that.
//
// A ward with NO evidence of either kind is printed as missing and no row is
// written for it. That is the whole discipline of this file: a missing
// coordinate asks, and an invented one does not.
//
//   node scripts/linden-wards.mjs
//
// Writes data/linden-wards.csv. The rows go into places-by-hand.csv, and
// `npm run distances` then measures the road to each one.
import fs from 'node:fs';
import path from 'node:path';

const ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const CACHE = path.resolve('./data/overpass-cache');
const OUT = './data/linden-wards.csv';

// Linden and the river either side of it. Tight on purpose: a wide box picks
// up a Victory Valley or a Retrieve somewhere else in Guyana.
const BOX = '5.90,-58.44,6.10,-58.20';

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
 * The wards to look for, as Linden says them.
 *
 * Written down rather than discovered, because a boundary called
 * "Christianburg - Victory Valley - Wismar Hill" has to be read as three
 * wards and nothing in the string says so. The `also` spellings are how the
 * map writes them where it differs - "W. Housing Scheme" abbreviated,
 * "Silver Town" with the space.
 */
const WARDS = [
  { place: 'Christianburg', also: [] },
  { place: 'Victory Valley', also: [] },
  { place: 'Wismar Hill', also: [] },
  { place: 'One Mile', also: [] },
  { place: 'Half Mile', also: [] },
  { place: 'Silvertown', also: ['silver town'] },
  { place: 'Green Valley', also: [] },
  { place: 'Retrieve', also: [] },
  { place: 'Kara Kara', also: [] },
  { place: 'Bamia', also: [] },
  { place: 'Watooka', also: [] },
  { place: 'Speightland', also: [] },
  { place: 'Wismar Housing Scheme', also: ['w. housing scheme', 'wismar housing'] },
  { place: 'Washer Pond', also: [] },
  // Named by Linden but not by the map, every one of them checked:
  // Richmond Hill, Canvas City, Rainbow City, Winners Valley, Old England,
  // Block 22, Fair's Rest, Lichfield, Industrial Area. No boundary, no
  // school, no health centre, no node. They stay out until something on the
  // map names them.
];

const R = 6371;
const km = (a, b) => {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

console.log('surveying the wards of Linden');

const named = await ask(
  '[out:json][timeout:300];nwr["name"](' + BOX + ');out center tags;',
  'linden-wards-2-named',
);

const point = (e) => {
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  return lat === undefined || lon === undefined ? null : { lat, lon };
};

/** Everything whose name holds this ward's name, split by what kind of evidence it is. */
function evidence(ward) {
  const forms = [ward.place.toLowerCase(), ...ward.also];
  const own = [];
  const shared = [];
  for (const e of named) {
    const name = String(e.tags?.name ?? '');
    const low = name.toLowerCase();
    if (!forms.some((f) => low.includes(f))) continue;
    const at = point(e);
    if (!at) continue;
    // A river and a mine are named after the ward and are no use for finding
    // it. The Bamia River is a stream several kilometres long and the
    // Northeast Kara Kara Mine is a bauxite quarry: the middle of either is
    // a point nobody lives at, and averaging it in dragged both wards off by
    // more than two kilometres. A school, a clinic, a masjid or a house is
    // somewhere a car can stop.
    const t = e.tags ?? {};
    if (t.waterway || t.natural || t.landuse) continue;
    // A boundary naming several wards is the fallback; anything else names
    // this ward in particular.
    const isBoundary = e.type === 'relation' || t.boundary !== undefined;
    (isBoundary ? shared : own).push({ name, at });
  }
  return { own, shared };
}

const rows = [];
const missing = [];

for (const ward of WARDS) {
  const { own, shared } = evidence(ward);
  const use = own.length > 0 ? own : shared;
  const from = own.length > 0 ? 'named after it' : 'ward boundary';
  if (use.length === 0) {
    missing.push(ward.place);
    continue;
  }
  const lat = use.reduce((s, x) => s + x.at.lat, 0) / use.length;
  const lon = use.reduce((s, x) => s + x.at.lon, 0) / use.length;
  const spread = Math.max(...use.map((x) => km({ lat, lon }, x.at)));
  rows.push({
    place: ward.place,
    lat: lat.toFixed(4),
    lon: lon.toFixed(4),
    source: (use.length === 1 ? '' : 'mean of ') + use.map((x) => x.name).join(', '),
    from,
    spread: spread.toFixed(2),
  });
  console.log(
    '  ' +
      ward.place.padEnd(22) +
      String(use.length).padStart(2) +
      ' ' +
      from.padEnd(15) +
      lat.toFixed(4) +
      ' ' +
      lon.toFixed(4) +
      '  spread ' +
      spread.toFixed(2) +
      ' km',
  );
}

if (missing.length > 0) {
  console.log('');
  console.log('  nothing on the map names these, so no row is written:');
  for (const m of missing) console.log('    ' + m);
}

const head = [
  '# The wards of Linden, located from the map by scripts/linden-wards.mjs.',
  '#',
  '# `from` says which kind of evidence: a thing NAMED AFTER the ward, which',
  '# is a tight point, or the ward BOUNDARY it shares with its neighbours,',
  '# which is a constituency and only good enough to put it in the town.',
  '# `spread_km` is how far the furthest piece of evidence sits from the',
  '# figure written down - read it before trusting a row.',
  '#',
  '# Linden is one flat fare, so a few hundred metres changes no price. These',
  '# coordinates are for finding the town, not for charging across it.',
  'place,lat,lon,from,spread_km,source',
];
const body = rows.map((r) =>
  [r.place, r.lat, r.lon, r.from, r.spread, '"' + r.source.replace(/"/g, "'") + '"'].join(','),
);
fs.writeFileSync(path.resolve(OUT), head.concat(body).join('\n') + '\n', 'utf8');
console.log('');
console.log(rows.length + ' ward(s) written to ' + OUT + ', ' + missing.length + ' left unplaced');
