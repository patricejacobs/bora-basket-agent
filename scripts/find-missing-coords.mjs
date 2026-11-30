// The priced places the shop cannot put on a map, and what the map holds for
// them.
//
//   node scripts/find-missing-coords.mjs
//
// A place with no coordinate cannot be pin-checked, cannot be matched to a
// car coming free nearby, and - since the associate's card started offering
// the area - cannot be shown to a driver at all. The card falls through to
// "ring them", which is the honest answer and the least useful one.
//
// It proposes nothing on its own authority: for each name it prints every
// node the Overpass cache holds under that name, the nearest priced place to
// each, and the stretch that neighbour sits on. A candidate whose nearest
// priced neighbour is on the same stretch as the row's own band is one a
// person can accept in a second; one that is not wants a second look.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const NL = String.fromCharCode(10);
const src = (f) => pathToFileURL(resolve('src', f)).href;
const { tariff, plain, stretchOfBand } = await import(src('zones.ts'));
const { coordsFor, straightKm } = await import(src('place-coords.ts'));
const { landmarkNames, pinForLandmark } = await import(src('landmark-memory.ts'));

const located = [];
for (const z of tariff()) {
  const at = coordsFor(z.place);
  if (at) located.push({ place: z.place, stretch: stretchOfBand(z.zone), at });
}

const missing = tariff().filter((z) => !coordsFor(z.place));
console.log(`${missing.length} priced place(s) the shop cannot locate`);
console.log('');

// Every named node in the cache, once.
const nodes = new Map();
for (const f of fs.readdirSync('data/overpass-cache')) {
  if (!f.endsWith('.json')) continue;
  let els = [];
  try {
    els = JSON.parse(fs.readFileSync(`data/overpass-cache/${f}`, 'utf8')).elements ?? [];
  } catch {
    continue;
  }
  for (const e of els) {
    const name = e.tags?.name?.trim();
    if (!name) continue;
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    if (lat === undefined || lon === undefined) continue;
    const key = plain(name);
    const seen = nodes.get(key) ?? [];
    if (seen.some((s) => Math.abs(s.lat - lat) < 1e-4 && Math.abs(s.lon - lon) < 1e-4)) continue;
    seen.push({
      name,
      lat,
      lon,
      kind: e.tags.place ?? e.tags.amenity ?? e.tags.office ?? e.tags.highway ?? '',
      from: f,
    });
    nodes.set(key, seen);
  }
}

const rows = [];
for (const z of missing) {
  const want = stretchOfBand(z.zone);
  const found = nodes.get(plain(z.place)) ?? [];
  console.log(`${z.place}  —  row says ${want}, $${z.fee}`);
  if (found.length === 0) {
    // THE THINGS NAMED AFTER IT, which is the file's own precedent: "a health
    // centre called Moblissa Health Centre is evidence of where Moblissa is".
    //
    // The landmark book carries 957 buildings with coordinates now, so that
    // reasoning is a lookup rather than an afternoon. A school called Canal
    // Number One Primary School is where Canal Number One is.
    const named = landmarkNames().filter((l) => l.includes(plain(z.place)));
    if (named.length === 0) {
      console.log('     no node of that name, and nothing named after it');
      console.log('');
      continue;
    }
    for (const l of named) {
      const pin = pinForLandmark(l);
      if (!pin) {
        console.log(`     named after it: ${l} — but in more than one village, so no pin`);
        continue;
      }
      const at = { latitude: pin.latitude, longitude: pin.longitude };
      const onOwn = located
        .map((p) => ({ ...p, km: straightKm(at, p.at) }))
        .filter((p) => Number.isFinite(p.km) && p.stretch === want)
        .sort((a, b) => a.km - b.km)[0];
      const agrees = Boolean(onOwn && onOwn.km <= 5);
      console.log(
        `     named after it: ${l.padEnd(42)}${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)}` +
          (onOwn ? `  own stretch: ${onOwn.km.toFixed(1)}km ${onOwn.place}` : '  nothing on its own stretch') +
          (agrees ? '   <= AGREES' : ''),
      );
      if (agrees) {
        rows.push({
          place: z.place,
          lat: pin.latitude,
          lon: pin.longitude,
          why: `${pin.name}, which is named after it, ${onOwn.km.toFixed(1)} km from ${onOwn.place}`,
        });
      }
    }
    console.log('');
    continue;
  }
  for (const n of found) {
    const at = { latitude: n.lat, longitude: n.lon };
    const ranked = located
      .map((p) => ({ ...p, km: straightKm(at, p.at) }))
      .filter((p) => Number.isFinite(p.km))
      .sort((a, b) => a.km - b.km);
    const near = ranked[0];
    // Judged against the nearest place ON THE ROW'S OWN STRETCH, not the
    // nearest place of any kind.
    //
    // The first version compared against the nearest located neighbour full
    // stop, and that misreads a stretch the shop has not placed much of.
    // Vive-la-Force is a West Bank village and its nearest LOCATED neighbour
    // is on the East Bank across the river, so the check called it a
    // disagreement. The question is not "what is nearest" but "is this near
    // anything on the road this row claims to be on".
    const onOwn = ranked.find((p) => p.stretch === want);
    const agrees = Boolean(onOwn && onOwn.km <= 5);
    console.log(
      `     ${n.lat.toFixed(5)}, ${n.lon.toFixed(5)}  ${(n.kind || '?').padEnd(12)}` +
        (near ? `nearest ${near.km.toFixed(1)}km ${near.place} (${near.stretch})` : 'nothing near') +
        (onOwn ? `  |  own stretch: ${onOwn.km.toFixed(1)}km ${onOwn.place}` : '  |  nothing on its own stretch') +
        (agrees ? '   <= AGREES' : ''),
    );
    if (agrees) {
      rows.push({
        place: z.place,
        lat: n.lat,
        lon: n.lon,
        why: `the ${n.name} ${n.kind || 'node'}, ${onOwn.km.toFixed(1)} km from ${onOwn.place}`,
      });
    }
  }
  console.log('');
}

// One per place: the first candidate that agreed.
const once = [];
const taken = new Set();
for (const r of rows) {
  if (taken.has(r.place)) continue;
  taken.add(r.place);
  once.push(r);
}

fs.writeFileSync(
  'data/missing-coords-found.csv',
  [
    '# Candidates for the priced places the shop could not locate, from the',
    '# Overpass cache. Written by scripts/find-missing-coords.mjs; nothing is',
    '# applied by it. A candidate is listed when there is a priced place within',
    '# 5 km ON THE STRETCH THE ROW ITSELF CLAIMS - not merely a nearest',
    '# neighbour of any kind, which misreads a stretch the shop has placed',
    '# little of: Vive-la-Force is a West Bank village whose nearest LOCATED',
    '# neighbour is across the river on the East Bank. The rest are in the',
    '# output for a person to read.',
    'place,lat,lon,source',
    ...once.map((r) => `${r.place},${r.lat.toFixed(5)},${r.lon.toFixed(5)},"${r.why}"`),
  ].join(NL) + NL,
  'utf8',
);

console.log(`${once.length} of ${missing.length} have a candidate that agrees with their own band.`);
console.log('Written to data/missing-coords-found.csv. Nothing applied.');
