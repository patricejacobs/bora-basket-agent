// Road distance from Georgetown to every place in the tariff that has not
// got one yet.
//
//     npm run distances
//
// The tariff was measured two ways. 149 places carry a real road distance
// in data/road-distances.csv — that is where "$88 a road kilometre for
// Mahaicony" comes from. The 190 rows priced for Berbice and Linden were
// measured as the crow flies, because that is what a map node gives you for
// nothing. The two agree on this corridor by luck: the road runs about a
// fifth longer here, and in town it runs twice as long.
//
// So this asks a router. Coordinates come from the files the shop already
// has — the Overpass surveys, places-found.csv, places-by-hand.csv — and
// never from memory: an invented coordinate put Mahaicony at 44 road km
// against the 57 the existing file records, which is the whole reason this
// is a script and not a paragraph.
//
// OSRM's demo server is donated, so the work goes up in batches through the
// table service rather than one request per place, and every answer is kept
// in data/overpass-cache so a second run asks nothing.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const src = (f) => pathToFileURL(path.resolve('src', f)).href;
const { zones } = await import(src('zones.ts'));

/** Stabroek, which is where the tariff is measured from. */
const FROM = { lat: 6.8077, lon: -58.1622 };

const CACHE = path.resolve('./data/overpass-cache');
const OUT = path.resolve('./data/road-distances.csv');
const BATCH = 40;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/* ------------------------------------------------- what is already measured */
const existing = new Map();
for (const line of fs.readFileSync(OUT, 'utf8').split(/\r?\n/).slice(1)) {
  const cells = line.split(',');
  const place = (cells[0] ?? '').trim();
  const roadKm = Number(cells[4]);
  if (place && Number.isFinite(roadKm) && roadKm > 0) existing.set(place.toLowerCase(), roadKm);
}

/* ------------------------------------------------------ where places are */
const coords = new Map();
const note = new Map();

const remember = (name, lat, lon, source) => {
  const key = String(name ?? '').trim().toLowerCase();
  if (!key || coords.has(key)) return;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  coords.set(key, { lat, lon });
  note.set(key, source);
};

// The review file, which carries a latitude and longitude per place.
for (const line of fs.readFileSync('./data/places-found.csv', 'utf8').split(/\r?\n/).slice(1)) {
  const cells = line.split(',');
  remember(cells[0], Number(cells[3]), Number(cells[4]), 'places-found.csv');
}

// The two Linden schemes the map has no node for.
if (fs.existsSync('./data/places-by-hand.csv')) {
  for (const line of fs.readFileSync('./data/places-by-hand.csv', 'utf8').split(/\r?\n/)) {
    const row = line.trim();
    if (row === '' || row.startsWith('#') || row.startsWith('place,')) continue;
    const cells = row.split(',');
    remember(cells[0], Number(cells[1]), Number(cells[2]), 'places-by-hand.csv');
  }
}

/**
 * The names one map node answers to.
 *
 * The Corentyne's villages are numbered and the map keeps the second name
 * in the same string — "No. 11 or Treumeit". The tariff carries Treumeit,
 * so looking up the full name finds nothing and the village goes unmeasured.
 * A bare number is not registered: "No. 4" would claim every address with a
 * 4 in it, which is the same reason it is not a place name in the tariff.
 */
const namesOf = (mapName) => {
  const out = [mapName];
  for (const part of String(mapName).split(/\s+or\s+|\s*\/\s*/i)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const stripped = trimmed.replace(/^(?:no[.]?|number)[ ]*[0-9]+[ ]*/i, '').trim();
    if (stripped) out.push(stripped);
    if (stripped && stripped.toLowerCase() !== trimmed.toLowerCase()) out.push(trimmed);
  }
  return out;
};

// Every place node the surveys fetched, under every name it answers to.
for (const file of fs.readdirSync(CACHE).filter((f) => f.endsWith('.json'))) {
  let els = [];
  try {
    els = JSON.parse(fs.readFileSync(path.join(CACHE, file), 'utf8')).elements ?? [];
  } catch {
    continue;
  }
  for (const el of els) {
    if (!el.tags?.name || !el.tags?.place) continue;
    const at = el.center ?? (typeof el.lat === 'number' ? { lat: el.lat, lon: el.lon } : null);
    if (!at) continue;
    for (const name of namesOf(el.tags.name)) remember(name, at.lat, at.lon, file);
  }
}

console.log(`${coords.size} places located from files the shop already holds`);

/* ----------------------------------------------------------- what is wanted */
/**
 * Everything that might want a fare — not only what already has one.
 *
 * Measuring just the tariff could never finish the job: a village cannot be
 * priced without a road distance, and it was not getting a road distance
 * until it was in the tariff. Treumeit went round that loop twice. So the
 * surveys are read too, and every name they offer is measured whether it is
 * priced yet or not.
 */
const candidates = new Map();
for (const z of zones()) candidates.set(z.place.toLowerCase(), z.place);

for (const survey of ['./data/coast-to-moleson-creek.csv', './data/highway-to-linden.csv']) {
  if (!fs.existsSync(survey)) continue;
  for (const line of fs.readFileSync(survey, 'utf8').split(/\r?\n/).slice(1)) {
    const name = (line.split(',')[1] ?? '').trim();
    if (!name) continue;
    for (const alias of namesOf(name)) {
      if (!candidates.has(alias.toLowerCase())) candidates.set(alias.toLowerCase(), alias);
    }
  }
}

const wanted = [];
const unlocated = [];
for (const [key, place] of candidates) {
  if (existing.has(key)) continue;
  const at = coords.get(key);
  if (!at) {
    unlocated.push(place);
    continue;
  }
  wanted.push({ place, ...at });
}

console.log(`${wanted.length} to measure, ${unlocated.length} with no coordinate to measure from`);

/* ------------------------------------------------------------- the routing */
const straight = (a, b) => {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const l1 = (a.lat * Math.PI) / 180;
  const l2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(l1) * Math.cos(l2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/**
 * A short hash of what was asked, so the cache cannot answer a different
 * question.
 *
 * The batches were numbered, and a router answer is a row of distances by
 * POSITION. Adding one place shifts every position after it, so a cached
 * answer to the old batch would have been read as the new one — every fare
 * after the insertion wrong by one place, and nothing to show it.
 */
const stamp = (text) => {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

async function table(points, name) {
  const file = path.join(CACHE, `${name}.json`);
  if (fs.existsSync(file)) {
    console.log(`  ${name}: from cache`);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  const coordList = [FROM, ...points].map((p) => `${p.lon},${p.lat}`).join(';');
  const url =
    `https://router.project-osrm.org/table/v1/driving/${coordList}` +
    `?sources=0&annotations=distance,duration`;
  const res = await fetch(url, { headers: { 'user-agent': 'tariff-distance/1.0' } });
  if (!res.ok) throw new Error(`${name}: router answered ${res.status}`);
  const body = await res.json();
  if (body.code !== 'Ok') throw new Error(`${name}: ${body.code} ${body.message ?? ''}`);
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(body), 'utf8');
  console.log(`  ${name}: ${points.length} measured`);
  return body;
}

const measured = [];
const refused = [];
for (let i = 0; i < wanted.length; i += BATCH) {
  const slice = wanted.slice(i, i + BATCH);
  const asked = slice.map((p) => `${p.lon},${p.lat}`).join(';');
  const body = await table(slice, `road-${stamp(asked)}`);
  const dist = body.distances?.[0] ?? [];
  const time = body.durations?.[0] ?? [];
  slice.forEach((p, n) => {
    const metres = dist[n + 1];
    const seconds = time[n + 1];
    if (!Number.isFinite(metres) || metres <= 0) {
      refused.push(p.place);
      return;
    }
    measured.push({
      place: p.place,
      straightKm: Math.round(straight(FROM, p) * 10) / 10,
      roadKm: Math.round((metres / 1000) * 10) / 10,
      minutes: Math.round((seconds ?? 0) / 60),
      // Kept with the distance, because the shop has nothing else that
      // knows where these places are: `places-found.csv` covers the 151
      // reviewed long ago, and everything priced since was located from the
      // map for this file and then forgotten. Without them a car coming
      // free at Corriverton cannot be matched to a passenger at Crabwood
      // Creek, four kilometres away.
      lat: p.lat,
      lon: p.lon,
      source: note.get(p.place.toLowerCase()) ?? '',
    });
  });
  if (i + BATCH < wanted.length) await wait(1200);
}

/* ------------------------------------------------------------- written down */
const lines = [
  'place,straight_km,road_km,minutes,road_over_straight,lat,lon,located_from,status',
];
for (const m of measured) {
  const ratio = m.straightKm > 0 ? (m.roadKm / m.straightKm).toFixed(2) : '';
  lines.push(
    [m.place, m.straightKm, m.roadKm, m.minutes, ratio, m.lat, m.lon, m.source, 'ok'].join(','),
  );
}
fs.writeFileSync('./data/road-distances-added.csv', lines.join('\n') + '\n', 'utf8');

console.log('');
console.log(`${measured.length} road distances written to data/road-distances-added.csv`);
if (refused.length > 0) {
  console.log(`  ${refused.length} the router could not reach: ${refused.slice(0, 12).join(', ')}`);
}
if (unlocated.length > 0) {
  console.log(`  ${unlocated.length} with no coordinate: ${unlocated.slice(0, 12).join(', ')}`);
}

const ratios = measured.filter((m) => m.straightKm > 1).map((m) => m.roadKm / m.straightKm);
if (ratios.length > 0) {
  ratios.sort((a, b) => a - b);
  console.log('');
  console.log(`road is longer than straight by a median of ${ratios[Math.floor(ratios.length / 2)].toFixed(2)}x`);
}
for (const anchor of ['New Amsterdam', 'Corriverton', 'Moleson Creek', 'Linden', 'Wisroc']) {
  const m = measured.find((x) => x.place.toLowerCase() === anchor.toLowerCase());
  if (m) {
    console.log(`  ${anchor.padEnd(16)} ${String(m.straightKm).padStart(6)} straight  ${String(m.roadKm).padStart(6)} road  ${m.minutes} min`);
  }
}
