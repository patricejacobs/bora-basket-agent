// Places from a Google My Maps export, into the landmark book.
//
//   node scripts/kml-landmarks.mjs "C:/path/to/My Map.kml"
//
// Google My Maps exports KML. Each pin is a <Placemark> with a <name> and a
// <Point><coordinates>, and the coordinates are LONGITUDE FIRST — lon,lat,alt
// — which is the opposite of every other file in this shop. Reading them in
// the order they are written would put Georgetown in the Atlantic.
//
// It appends to data/landmarks-by-hand.csv with the village left blank, so
// `npm run streets` works it out by the same rule every landmark read off the
// map goes through: the nearest priced marker inside its own stretch's reach.
//
// WHAT IT LEAVES OUT, and says so rather than silently:
//
//   - anything that is not a single Point. A My Maps file carries directions
//     as a <LineString>, and a route is not a place.
//   - the scratch pins every map collects: "Test Point", "Point 2",
//     "Untitled". A name nobody would type is not a landmark.
//   - a name the shop already knows, from either book, because the map is
//     not the authority on a village the tariff prices.
//
// It writes nothing it cannot explain, and the KML itself is never copied
// into the repository: a sales map is the shop's own business and only the
// landmark rows are wanted here.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const NL = String.fromCharCode(10);
const src = (f) => pathToFileURL(resolve('src', f)).href;
const { findZone, plain } = await import(src('zones.ts'));
const { areasForLandmark, landmarkKey, takesAVillagesName, namesOnlyItsKind } = await import(
  src('landmark-memory.ts')
);

const file = process.argv[2];
if (!file) {
  console.error('Give the KML file as the first argument.');
  process.exit(1);
}
const xml = fs.readFileSync(file, 'utf8');

/** A <name> that may be wrapped in CDATA, which My Maps does for apostrophes. */
const nameOf = (block) => {
  const raw = /<name>([\s\S]*?)<\/name>/.exec(block)?.[1] ?? '';
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
  return (cdata ? cdata[1] : raw)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
};

/** The scratch a map collects while somebody is learning it. */
const isScratch = (name) =>
  /^(test\b|untitled|point\s*\d*$|new point|directions? from)/i.test(name.trim());

const kept = [];
const skipped = [];

for (const block of xml.split('<Placemark>').slice(1)) {
  const placemark = block.split('</Placemark>')[0] ?? '';
  const name = nameOf(placemark);
  if (!name) {
    skipped.push(['(no name)', 'a placemark with no name']);
    continue;
  }

  // A route is not a place.
  if (!/<Point>/.test(placemark)) {
    skipped.push([name, 'not a single point — a line or a shape']);
    continue;
  }
  if (isScratch(name)) {
    skipped.push([name, 'scratch left over from building the map']);
    continue;
  }

  const coords = /<coordinates>([\s\S]*?)<\/coordinates>/.exec(placemark)?.[1] ?? '';
  // LONGITUDE FIRST. See the note at the top.
  const [lonText, latText] = coords.trim().split(',');
  const lat = Number(latText);
  const lon = Number(lonText);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    skipped.push([name, 'no readable coordinate']);
    continue;
  }

  const key = landmarkKey(name);
  if (!key) {
    skipped.push([name, 'leaves no usable name — too short, or only a number']);
    continue;
  }
  if (takesAVillagesName(key)) {
    skipped.push([name, 'is the name of a village the tariff prices — the village keeps it']);
    continue;
  }
  if (namesOnlyItsKind(key)) {
    skipped.push([name, 'names only the kind of thing it is']);
    continue;
  }
  const already = findZone(name);
  if (already.kind === 'found' && plain(already.match.place) === plain(name)) {
    skipped.push([name, `already priced as ${already.match.place}`]);
    continue;
  }
  if (areasForLandmark(name).length > 0) {
    skipped.push([name, 'already in the landmark book']);
    continue;
  }

  kept.push({ name, lat, lon, key });
}

// A name the map holds twice is a question, not an answer — but it is the
// MAP's question, so it is reported rather than resolved. Both rows go in and
// the book will hold it in two villages, which makes the shop ask.
const seen = new Map();
for (const k of kept) seen.set(k.key, (seen.get(k.key) ?? 0) + 1);
const twice = [...seen.entries()].filter(([, n]) => n > 1);

console.log(`${kept.length} place(s) to add, ${skipped.length} left out`);
console.log('');
for (const k of kept) {
  console.log(`   + ${k.name.padEnd(40)}${k.lat.toFixed(5)}, ${k.lon.toFixed(5)}`);
}
console.log('');
for (const [name, why] of skipped) {
  console.log(`   - ${name.padEnd(40)}${why}`);
}
if (twice.length > 0) {
  console.log('');
  for (const [key, n] of twice) {
    console.log(
      `   ! "${key}" is pinned ${n} times at different spots. Both go in, so the shop will` +
        ' ASK which — check the map if that is not what you meant.',
    );
  }
}

if (kept.length === 0) {
  console.log('');
  console.log('Nothing to add.');
  process.exit(0);
}

const OUT = 'data/landmarks-by-hand.csv';
const had = fs.readFileSync(OUT, 'utf8').replace(/\s*$/, '');
const from = file.replace(/\\/g, '/').split('/').pop();
const rows = kept.map(
  (k) => `${k.name},${k.lat.toFixed(7)},${k.lon.toFixed(7)},,"from ${from}"`,
);
fs.writeFileSync(
  OUT,
  `${had}${NL}#${NL}# From ${from}, read by scripts/kml-landmarks.mjs.${NL}${rows.join(NL)}${NL}`,
  'utf8',
);
console.log('');
console.log(`Written to ${OUT}. Run npm run streets to work out each village.`);
