/**
 * The streets of the places the shop serves, from the map.
 *
 *   npm run streets
 *
 * The tariff is 185 village names. "Lot 20 Garnet Street" is not one of
 * them, so a trip from it could not be priced — and the shop's own memory
 * only ever knows the streets it has already delivered to, which on the
 * first day is none of them.
 *
 * OpenStreetMap knows them. This asks Overpass for every named street in
 * the strip the shop serves, and for every ward and village marked on it,
 * and pairs each street with the nearest one. A street two hundred metres
 * from the Kitty marker is in Kitty.
 *
 * Nothing is applied and nothing is sent anywhere. It writes a CSV for a
 * person to read, the way `npm run roads` writes its own — and the shop
 * loads it at boot only for streets nobody has delivered to yet, because a
 * delivery that actually happened outranks a guess from a map.
 *
 * No key and no account: Overpass is free. It is somebody's donated
 * server, so this asks in a handful of large tiles rather than a thousand
 * small ones, and waits between them.
 *
 * It writes a SECOND book the same way: the civic landmarks. A passenger
 * says "the Brickdam Police Station" or "Queen's College" far more readily
 * than they recite a lot number, and the tariff holds neither. Every tile
 * here already knows its markers, its reach and which side of the border
 * it is on, so the landmarks are one more question per tile rather than a
 * second importer that would drift out of step with this one.
 */
import fs from 'node:fs';
import path from 'node:path';
import { findZone, plain, tariff } from './zones.ts';
import { tariffNameFor } from './marker-name.ts';
import { coordsFor } from './place-coords.ts';
import { isStreetTypeWord, nearestByName, streetKey } from './street-memory.ts';
import { narrowWards, type WardsByHand } from './street-wards.ts';
import { landmarkKey, namesOnlyItsKind, takesAVillagesName } from './landmark-memory.ts';
import { parseCsv } from './catalog/import-csv.ts';

const OUT = path.resolve('./data/streets.csv');
const CIVIC_OUT = path.resolve('./data/landmarks.csv');
const CIVIC_BY_HAND = path.resolve('./data/landmarks-by-hand.csv');
const BY_HAND_WARDS = path.resolve('./data/streets-by-hand.csv');
const CIVIC_KINDS = path.resolve('./data/landmark-kinds.csv');

/**
 * What KIND of thing each hand-added landmark is.
 *
 * The mapped landmarks arrive tagged, because an Overpass tag is what
 * selected them: `amenity=school`, `amenity=hospital`, and 25 more. The
 * hand-added ones arrived with nothing, and this importer wrote the string
 * `by-hand` into the kind column for every one of them — which is honest
 * about WHERE the row came from and silent about WHAT it is.
 *
 * Counted: 299 of 1,255 landmarks, a fifth of the book, carried no kind.
 *
 * IN ITS OWN FILE rather than a sixth column on landmarks-by-hand.csv. That
 * file is hand-kept and its `source` column holds paragraphs — the reasoning
 * for a coordinate somebody corrected, the date and whose word it was — some
 * of them spanning several lines inside their quotes. Adding a column means
 * rewriting all of it through a CSV writer, and the one thing worth keeping
 * there is exactly what a rewrite flattens. A kind is also a different fact
 * from a position, and the two are maintained by different evidence.
 *
 * Keyed by the landmark as the BOOK stores it, not as the CSV spells it, so
 * the lookup is an exact string match on what `landmarkKey` already made.
 */
function byHandKinds(): Map<string, string> {
  const out = new Map<string, string>();
  if (!fs.existsSync(CIVIC_KINDS)) return out;
  for (const line of fs.readFileSync(CIVIC_KINDS, 'utf8').split(/\r?\n/)) {
    const row = line.trim();
    if (row === '' || row.startsWith('#') || row.startsWith('landmark,')) continue;
    const cells = parseCsv(row)[0] ?? [];
    const key = (cells[0] ?? '').trim();
    const kind = (cells[1] ?? '').trim();
    if (key && kind) out.set(key, kind);
  }
  return out;
}

/**
 * Landmarks the shop knows and the map does not hold.
 *
 * This file is written from Overpass, so anything added to landmarks.csv by
 * hand is erased on the next run. These are merged in instead, the same way
 * places-by-hand.csv is merged into the tariff.
 *
 * Reported from the live base: a passenger asked for a car "from Thirst Park
 * to Agricola". Agricola is priced; Thirst Park is in none of the three books
 * and NOTHING named "thirst" exists anywhere in the Overpass cache. So the
 * base had nothing to write down, the words went to the model, and the
 * passenger was asked for a pickup twice.
 *
 * It could not have been taught either: `streetKey` demands a street-type
 * word and "park" is not one, so `street Thirst Park = Ruimveldt` would have
 * been refused without saying so. And a brewery would never have been
 * imported even if the map held it — the civic set is schools, police,
 * hospitals, markets, churches and government offices, and industry was left
 * out as a NAME. This file is how a name people actually use gets in anyway.
 *
 * The village may be left blank, in which case it is worked out the same way
 * every landmark read off the map is: the nearest priced marker within its
 * own stretch's reach.
 */
function civicByHand(): { name: string; at: { lat: number; lon: number }; place: string }[] {
  if (!fs.existsSync(CIVIC_BY_HAND)) return [];
  const out: { name: string; at: { lat: number; lon: number }; place: string }[] = [];
  for (const line of fs.readFileSync(CIVIC_BY_HAND, 'utf8').split(/\r?\n/)) {
    const row = line.trim();
    if (row === '' || row.startsWith('#') || row.startsWith('landmark,')) continue;
    // A COMMA IN THE NAME. `Ministry of Health, Guyana` and five others came
    // off a map with a comma in the name, and splitting on commas made the
    // latitude read " Guyana" — NaN — so the row was dropped without a word.
    // Six of three hundred, lost in silence, and the only reason it was
    // noticed is that a report counted the pins that produce no fare.
    //
    // parseCsv is the shop's existing reader and already handles a quoted
    // field and a doubled quote inside one. A rule about reading a CSV is
    // not a rule to have two of.
    const cells = parseCsv(row)[0] ?? [];
    const name = (cells[0] ?? '').trim();
    const lat = Number(cells[1]);
    const lon = Number(cells[2]);
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({ name, at: { lat, lon }, place: (cells[3] ?? '').trim() });
  }
  return out;
}

/**
 * The things a passenger names instead of an address.
 *
 * OpenStreetMap holds 7,725 named features inside Guyana across 294 kinds,
 * and most of them are no use here. `shop=yes` (282 of them), `office=company`
 * (178) and `tourism=viewpoint` (540, which looks like a bulk import) are
 * barely names; a hairdresser is not what somebody stands outside waiting
 * for a car.
 *
 * These are. They are where people actually go, their names are stable, and
 * they are the names said out loud: the school, the hospital, the station,
 * the church, the market, the stelling, the ministry. Commercial tags stay
 * out until somebody asks for one.
 */
const CIVIC: { tag: string; values: string[] }[] = [
  {
    tag: 'amenity',
    values: [
      // learning
      'school', 'college', 'university', 'kindergarten', 'library',
      // medicine
      'hospital', 'clinic', 'doctors', 'pharmacy', 'dentist',
      // the state
      'police', 'fire_station', 'courthouse', 'townhall', 'prison', 'post_office',
      // worship, which in Guyana is church, mosque and mandir alike
      'place_of_worship', 'community_centre',
      // getting about, and the two errands everybody runs
      'bus_station', 'ferry_terminal', 'marketplace', 'fuel', 'bank',
    ],
  },
  { tag: 'office', values: ['government'] },
  { tag: 'aeroway', values: ['aerodrome'] },
  { tag: 'leisure', values: ['stadium', 'sports_centre'] },
];

/** One Overpass question for every civic kind in a tile. */
const civicQuery = (box: string): string =>
  `[out:json][timeout:120];(` +
  CIVIC.map((c) => {
    const any = `^(${c.values.join('|')})$`;
    return (
      `node["${c.tag}"~"${any}"]["name"](${box});` +
      `way["${c.tag}"~"${any}"]["name"](${box});`
    );
  }).join('') +
  `);out tags center;`;

/** Which of the tags above this feature was kept for, for a person reading the CSV. */
function civicKind(tags: Record<string, string>): string {
  for (const c of CIVIC) {
    const had = tags[c.tag];
    if (had && c.values.includes(had)) return `${c.tag}=${had}`;
  }
  return '';
}

/**
 * A name that means too many places means nothing.
 *
 * `Health Center`, `Police Station`, `Nursery School`, `Ferry Terminal` -
 * real entries on the map, worth nothing to a passenger, because there is
 * one in every village and the name does not say which. Rather than keep a
 * hand-written list of junk, the book itself decides: a name found in more
 * than three places is not a landmark, it is a kind of building.
 *
 * The street index already believes this - `TOO_MANY_PLACES` is the same
 * rule, for `Railway Embankment Road` running through 28 villages - so this
 * is the shop's existing judgement applied to a second book, not a new one.
 */
const TOO_MANY_PLACES = 3;

/**
 * Where to ask. The coast the shop serves, in tiles small enough that
 * Overpass answers without timing out.
 *
 * West to east: Parika and the East Bank Essequibo, the two banks of the
 * Demerara, Georgetown itself, and the East Coast out to Mahaica.
 */
type Tile = { name: string; south: number; west: number; north: number; east: number };

/**
 * How far a street may sit from a marker and still belong to it — decided
 * by the MARKER, not by the tile it was fetched in.
 *
 * It was a property of the tile, and the tiles overlap: Georgetown was
 * asked at 600 metres and then asked again as part of the East Bank, which
 * reaches into the city at three kilometres. Ruimveldt kept every street
 * it had before, up to 1.08 km away, and the tightening did nothing. A
 * radius that depends on which rectangle a street happened to be fetched
 * in is not a rule about anything.
 *
 * Georgetown's wards sit 370 metres apart — I measured the markers — so a
 * street more than 600 metres from one is in a different ward. The coast
 * is the opposite: villages are strung along one road with their markers a
 * kilometre or two apart, and a tight radius there throws away streets
 * that really are in the village.
 */
const GEORGETOWN_KM = 0.6;
const COAST_KM = 3;

/**
 * Linden, measured rather than guessed, the way Georgetown's 600 metres was.
 *
 * Its markers are not spread like a city's wards: MacKenzie and Wismar sit
 * **510 metres** apart with the Linden marker between them, and Amelia's
 * Ward is nearly four kilometres off. At 600 m only 77 of the town's 157
 * named roads were caught; at 1.5 km, 121 of them.
 *
 * A street taking the nearest of three markers half a kilometre apart will
 * sometimes get the neighbouring ward, and here that costs nothing: the
 * whole town is one price, so there is no figure to be wrong about, and a
 * chauffeur navigates by the street name and the pin rather than by the
 * ward. In Georgetown the same slack cost $800 between two Golden Groves,
 * which is why that one is tight.
 */
const LINDEN_KM = 1.5;

const TILES: Tile[] = [
  // Georgetown's wards sit 370 metres apart on average — I measured the
  // markers — so a wide radius stops meaning "which ward is this street in"
  // and starts meaning "which ward is somewhere in this half of the city".
  //
  // It matters more than it looks, because only wards the TARIFF carries
  // are kept: a street in Block 7 or Section B, which the shop does not
  // price, was not dropped but attached to the nearest priced ward up to
  // three kilometres away. Ruimveldt and East La Penitence, two large
  // priced wards ringed by unpriced ones, quietly hoovered up the
  // neighbourhood.
  { name: 'Georgetown', south: 6.76, west: -58.19, north: 6.84, east: -58.10 },
  // The coast is the opposite case: villages are strung out along one road
  // and their markers are a kilometre or two apart, so a tight radius here
  // would throw away streets that are genuinely in the village.
  { name: 'East Bank Demerara', south: 6.5, west: -58.28, north: 6.79, east: -58.12 },
  { name: 'East Coast Demerara', south: 6.75, west: -58.11, north: 6.87, east: -57.88 },
  { name: 'West Bank and West Coast', south: 6.72, west: -58.42, north: 6.87, east: -58.14 },
  { name: 'East Bank Essequibo', south: 6.76, west: -58.72, north: 6.92, east: -58.38 },
  // Linden is a town with wards, not a village on a road: MacKenzie on the
  // east bank of the Demerara, Wismar on the west, Amelia's Ward south-east
  // of MacKenzie. They are a kilometre or two apart, so they are treated
  // like Georgetown's wards rather than like coast villages — a three
  // kilometre reach here would put every street in all three at once.
  { name: 'Linden', south: 5.94, west: -58.36, north: 6.08, east: -58.22 },
  // Berbice and the Corentyne. 181 villages are priced out here and not one
  // of their streets was ever imported, so a customer in New Amsterdam
  // naming a street got the same answer as somebody naming a street that
  // does not exist. The road runs from the Abary to the Suriname ferry.
  { name: 'West Coast Berbice', south: 6.10, west: -57.95, north: 6.60, east: -57.44 },
  { name: 'New Amsterdam and Canje', south: 6.10, west: -57.62, north: 6.38, east: -57.38 },
  { name: 'Corentyne', south: 5.78, west: -57.55, north: 6.30, east: -56.95 },
];

const ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

type Element = {
  type: string;
  tags?: Record<string, string>;
  center?: { lat: number; lon: number };
  lat?: number;
  lon?: number;
};

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/**
 * Answers already fetched, kept on disk.
 *
 * Overpass is somebody's donated server and these are big questions, so a
 * second run reads what the first one was given rather than asking again.
 * It is also the way in on a network that will not let this process out:
 * the file can be fetched by anything — curl, a browser — and dropped here.
 *
 * The cache is working material, not part of the shop: it is the CSV that
 * gets committed.
 */
const CACHE = path.resolve('./data/overpass-cache');

function cached(name: string): Element[] | null {
  const file = path.join(CACHE, `${name}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    const body = JSON.parse(fs.readFileSync(file, 'utf8')) as { elements?: Element[] };
    return body.elements ?? [];
  } catch {
    console.log(`  (${name}.json could not be read, asking instead)`);
    return null;
  }
}

/** One Overpass question, tried at each mirror in turn. */
async function ask(query: string, name = ''): Promise<Element[]> {
  if (name) {
    const had = cached(name);
    if (had) return had;
  }

  let lastError = '';
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          // A plain client name. Overpass asks who is calling; it does not
          // need to know whose shop this is.
          'user-agent': 'street-import/1.0',
        },
        body: new URLSearchParams({ data: query }).toString(),
      });
      if (!res.ok) {
        lastError = `${url} answered ${res.status}`;
        continue;
      }
      const text = await res.text();
      if (name) {
        fs.mkdirSync(CACHE, { recursive: true });
        fs.writeFileSync(path.join(CACHE, `${name}.json`), text, 'utf8');
      }
      const body = JSON.parse(text) as { elements?: Element[] };
      return body.elements ?? [];
    } catch (err) {
      lastError = `${url}: ${String(err)}`;
    }
  }
  throw new Error(`no Overpass mirror answered — ${lastError}`);
}

const where = (e: Element): { lat: number; lon: number } | null => {
  const lat = e.center?.lat ?? e.lat;
  const lon = e.center?.lon ?? e.lon;
  return typeof lat === 'number' && typeof lon === 'number' ? { lat, lon } : null;
};

/** Straight-line kilometres — the same haversine the rest of the shop uses. */
function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const rad = (d: number): number => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * A wrong ward is worse than no ward.
 *
 * No ward means the shop asks, which costs one tap. A wrong one prices the
 * trip from the wrong place and sends a car across town, and nobody finds
 * out until the chauffeur is standing somewhere else.
 */
/**
 * The city's own wards, read from the tariff rather than listed here: the
 * corridor is already the base's own answer to "is this Georgetown?".
 */
const inGeorgetown = new Set(
  tariff()
    .filter((z) => /georgetown/i.test(z.stretch))
    .map((z) => z.place),
);

/**
 * Linden's wards, which need a reach of their own.
 *
 * The corridor cannot say so: Linden sits on the East Bank corridor, which
 * is the road it is at the end of, and that corridor is otherwise villages
 * strung out along a highway where three kilometres is right. These four
 * are a town — MacKenzie and Wismar face each other across the Demerara,
 * half a kilometre apart — so neither a city reach nor a coast one fits.
 * See LINDEN_KM.
 */
const inLinden = new Set([
  'Linden',
  'MacKenzie',
  'Wismar',
  "Amelia's Ward",
  'Wisroc',
  'Blueberry Hill',
  // And the fourteen wards the tariff gained with Christianburg. Every one
  // of them belongs here rather than on the coast reach, and the comment
  // above says why: at three kilometres a marker in Wismar Hill reaches
  // clean across the river into MacKenzie, and the town becomes whichever
  // ward happened to be nearest. These are a town, so they get the town's
  // reach. A wrong ward inside Linden costs nothing because they are all
  // one price; a wrong ward is still a wrong answer to "where is this".
  'Christianburg',
  'Victory Valley',
  'Wismar Hill',
  'One Mile',
  'Half Mile',
  'Silvertown',
  'Green Valley',
  'Retrieve',
  'Kara Kara',
  'Bamia',
  'Watooka',
  'Speightland',
  'Wismar Housing Scheme',
  'Washer Pond',
  // Three Friends is NOT here. It is twelve kilometres down the river road
  // and outside the Linden tile entirely, so it gets no streets from this
  // and the coast reach is the right one for it if it ever does.
]);

/**
 * New Amsterdam is a town too, and its wards sit on top of each other.
 *
 * Out on the coast three kilometres is right, because the villages are
 * strung along one road a kilometre or two apart. Here they are not:
 * Vryman's Erven, Smythfield and Stanleytown are all New Amsterdam, and a
 * coast reach would file every street in the town under whichever marker
 * happened to be nearest, which is the Georgetown problem again.
 *
 * Same reach as Linden, and for the same reason — a wrong ward inside one
 * town costs nothing here, because they are all one price.
 */
const inNewAmsterdam = new Set([
  'New Amsterdam',
  "Vryman's Erven",
  'Smythfield',
  'Stanleytown',
  'Canje',
  'East Canje',
  'West Canje',
]);

/**
 * The two localities directly opposite the city, which need a reach that
 * does not cross the Demerara.
 *
 * Plantain Walk and Plastic City sat in the Georgetown block at $500 — the
 * flat city fare — while standing a few hundred metres from Vreed-en-Hoop on
 * the far side of the river. Banded with Vreed-en-Hoop at $2,900 on Patrice's
 * word, which moved them off the Georgetown corridor, which took them out of
 * `inGeorgetown` above, which handed them the COAST reach of three
 * kilometres. From that bank, three kilometres reaches across the water into
 * a city whose markers are 370 metres apart.
 *
 * It claimed two Georgetown landmarks immediately: the `Government Technical
 * Institute` on Woolford Avenue at 2.95 km, and the `Georgetown Sea Wall`.
 * Both had been refused before as outside every marker's reach, and both are
 * a ten-kilometre drive away by the harbour bridge.
 *
 * Measured, the way Georgetown's 600 metres and Linden's 1.5 km were. The
 * markers in this cluster sit **0.34 to 0.96 km** apart — Plastic City is
 * 0.34 km from Vreed-en-Hoop, Plantain Walk 0.61 km — which is ward spacing
 * and not village spacing. And every landmark these two legitimately hold is
 * within **0.63 km**: the college, the masjid, the police station, the post
 * office, the ferry terminal, St Swithin's. A kilometre keeps all eleven and
 * drops only the two from across the river.
 *
 * TWO NAMES AND NOT THE WHOLE CLUSTER, deliberately. Vreed-en-Hoop and its
 * neighbours have had the coast reach all along and still do; this is not a
 * judgement that they should keep it — the same 0.34-0.96 km measurement
 * argues they should not, and Vreed-en-Hoop's own three kilometres reaches
 * the same sea wall. It is only that nothing changed for them today, and a
 * reach change for ten places is a measurement pass of its own rather than
 * a repair bolted onto a price edit.
 */
const OPPOSITE_THE_CITY = new Set(['Plantain Walk', 'Plastic City']);
const ACROSS_THE_RIVER_KM = 1;

/** Four reaches, each measured against the place it is for. */
const reachFor = (place: string): number => {
  if (inGeorgetown.has(place)) return GEORGETOWN_KM;
  if (OPPOSITE_THE_CITY.has(place)) return ACROSS_THE_RIVER_KM;
  if (inLinden.has(place) || inNewAmsterdam.has(place)) return LINDEN_KM;
  return COAST_KM;
};

/**
 * Places the tariff carries that the map has no node for, located by hand.
 *
 * Without this they get no marker and none of their streets are placed —
 * Wisroc and Blueberry Hill are two of Linden's housing schemes and
 * OpenStreetMap holds neither as a settlement, only the school, the health
 * centre and the playground named after them. The coordinates and the
 * source for each are in data/places-by-hand.csv.
 */
const byHand = ((): { place: string; at: { lat: number; lon: number } }[] => {
  const file = path.resolve('./data/places-by-hand.csv');
  if (!fs.existsSync(file)) return [];
  const out: { place: string; at: { lat: number; lon: number } }[] = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const row = line.trim();
    if (row === '' || row.startsWith('#') || row.startsWith('place,')) continue;
    const cells = row.split(',');
    const place = (cells[0] ?? '').trim();
    const lat = Number(cells[1]);
    const lon = Number(cells[2]);
    if (!place || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (findZone(place).kind !== 'found') continue;
    out.push({ place, at: { lat, lon } });
  }
  return out;
})();

/**
 * The national border, as the map draws it.
 *
 * Fetched once rather than per tile: it is one set of ways and only the
 * Corentyne tile comes anywhere near it. The box is the mouth of the
 * Corentyne river and the stretch of border above it, which is the only
 * place the shop's tiles and another country overlap.
 */
const borderWays = await ask(
  `[out:json][timeout:300];` +
    `way["boundary"="administrative"]["admin_level"="2"](5.70,-57.60,6.60,-56.90);` +
    `out geom;`,
  'border-guyana-suriname',
);
const borderEdge: { lat: number; lon: number }[] = [];
for (const w of borderWays) {
  for (const point of (w as { geometry?: { lat: number; lon: number }[] }).geometry ?? []) {
    if (point) borderEdge.push({ lat: point.lat, lon: point.lon });
  }
}
console.log(`  border: ${borderWays.length} way(s), ${borderEdge.length} points`);

const found = new Map<string, { street: string; place: string; km: number }>();
const civicFound = new Map<
  string,
  { name: string; kind: string; place: string; km: number; at: { lat: number; lon: number } }
>();
/**
 * WHAT STREET A LANDMARK STANDS ON, in the map's own words.
 *
 * Asked for because the book could not answer it. A passenger says "St
 * Joseph's Mercy Hospital" and the shop knows the village and the gate's
 * coordinate and not the street, so a driver reading the card has a name, a
 * village and a tappable pin — and nothing he can say out loud to somebody
 * who asks him where he is going.
 *
 * NOT COMPUTED FROM THE COORDINATE, which was the first idea and is the wrong
 * one. The cache holds `center` per way, which is the midpoint of a segment
 * and not the nearest point on the road, so the nearest centre to St Joseph's
 * is Young Street at 103 m and Parade Street — the real address — is fifth.
 * Across the whole book the distance to the nearest centre runs to a median
 * of 89 m, and a Georgetown block is about 100 m, so the method names the
 * next street over as often as not. A street on a driver's card looks
 * authoritative, which makes a plausible guess worse than a blank.
 *
 * So the MAP'S OWN ANSWER is used instead: `addr:street`, which a person
 * wrote down about that building. Keyed by `key|place` — the same id as the
 * row it ends up on — so that a name standing in two villages gets a street
 * for each, from the building that is actually there, rather than one street
 * copied onto both.
 */
const claimedStreet = new Map<string, Set<string>>();
let streetsSeen = 0;
let placesSeen = 0;
let civicSeen = 0;
const civicRefused = { village: 0, kindOnly: 0, unplaced: 0, short: 0, abroad: 0 };

for (const tile of TILES) {
  const box = `${tile.south},${tile.west},${tile.north},${tile.east}`;
  process.stdout.write(`  ${tile.name.padEnd(26)}`);

  const slug = tile.name.toLowerCase().replace(/[^a-z]+/g, '-');
  const places = await ask(
    `[out:json][timeout:60];(node["place"](${box});way["place"](${box}););out tags center;`,
    `${slug}-places`,
  );
  const streets = await ask(
    `[out:json][timeout:90];way["highway"]["name"](${box});out tags center;`,
    `${slug}-streets`,
  );
  const civic = await ask(civicQuery(box), `${slug}-civic`);
  await wait(1500);

  // Nothing across the national border, either as a place or as a street.
  //
  // The Corentyne tile runs east to -56.95, which is past the river, so this
  // was offering Nieuw Nickerie - a Surinamese town of thirteen thousand -
  // as a marker, along with Waldeck, Van Pettenpolder, Corantijnpolder and
  // five more. Nothing was mispriced, only because the tariff has no name
  // for any of them and they were refused on that account. They would have
  // been the first thing priced by anybody working through the list of nodes
  // the tariff cannot name.
  //
  // `coast-villages.mjs` learned this already and says so: "South Drain is
  // the Suriname side of the ferry and the river test let it through, so the
  // admin boundary itself now decides which country a place is in." The
  // lesson never reached this file. It does the same thing now, from the
  // same admin_level=2 ways.
  const foreign = (p: { lat: number; lon: number }): boolean => {
    let nearest: { lat: number; lon: number } | null = null;
    let gap = Infinity;
    for (const b of borderEdge) {
      const d = Math.abs(b.lat - p.lat);
      if (d < gap) {
        gap = d;
        nearest = b;
      }
    }
    // More than a tenth of a degree from any of it and the border is not the
    // question here - this is the Demerara, three hundred kilometres west.
    if (!nearest || gap > 0.1) return false;
    return p.lon > nearest.lon;
  };

  // Only places the TARIFF carries. A street in a village the shop does not
  // price is a street it cannot use.
  const markers: { place: string; at: { lat: number; lon: number }; reach: number }[] = [];
  // Nodes the tariff has no name for, reported rather than dropped in
  // silence: this is the list that says which villages are missing.
  const unnamed: string[] = [];
  let abroad = 0;
  for (const p of places) {
    const name = p.tags?.name?.trim();
    const at = where(p);
    if (!name || !at) continue;
    if (foreign(at)) {
      abroad += 1;
      continue;
    }
    const named = tariffNameFor(name, at);
    if (!named) {
      unnamed.push(name);
      continue;
    }
    markers.push({ place: named, at, reach: reachFor(named) });
  }
  // And the ones the map has no node for, if this tile covers them. Without
  // these, a place the tariff carries but OpenStreetMap does not hold as a
  // settlement gets no marker at all and none of its streets are placed.
  for (const extra of byHand) {
    if (
      extra.at.lat < tile.south ||
      extra.at.lat > tile.north ||
      extra.at.lon < tile.west ||
      extra.at.lon > tile.east
    ) {
      continue;
    }
    if (markers.some((m) => m.place === extra.place)) continue;
    markers.push({ place: extra.place, at: extra.at, reach: reachFor(extra.place) });
  }

  placesSeen += markers.length;
  if (abroad > 0) {
    console.log(`    ${abroad} node(s) and way(s) across the border, left alone`);
  }
  if (unnamed.length > 0) {
    const say = [...new Set(unnamed)].sort();
    console.log(
      '    ' +
        say.length +
        ' map node(s) the tariff has no name for: ' +
        say.slice(0, 8).join(', ') +
        (say.length > 8 ? ', ...' : ''),
    );
  }

  for (const s of streets) {
    const name = s.tags?.name?.trim();
    const at = where(s);
    if (!name || !at) continue;
    if (foreign(at)) {
      abroad += 1;
      continue;
    }
    streetsSeen += 1;

    const key = streetKey(name);
    if (!key) continue;

    // The nearest marker that is within ITS OWN reach. A ward marker 900
    // metres away is not this street's ward however close it is compared
    // with the others.
    let best: { place: string; km: number } | null = null;
    for (const m of markers) {
      const d = km(at, m.at);
      if (d > m.reach) continue;
      if (!best || d < best.km) best = { place: m.place, km: d };
    }
    if (!best) continue;

    // The same street may appear as a dozen ways. Keep the nearest reading.
    const id = `${key}|${best.place}`;
    const had = found.get(id);
    if (!had || best.km < had.km) found.set(id, { street: key, place: best.place, km: best.km });
  }

  // And the landmarks, placed exactly as the streets were: the nearest
  // marker that is within ITS OWN reach. A school half a kilometre from the
  // Kitty marker is in Kitty, and one nine kilometres from everything is in
  // nothing and is left out rather than guessed at.
  for (const c of civic) {
    const name = c.tags?.name?.trim();
    const at = where(c);
    if (!name || !at) continue;
    if (foreign(at)) {
      civicRefused.abroad += 1;
      continue;
    }
    civicSeen += 1;

    // Too short to be a name anybody would type, and too short for the
    // matcher to be safe about: 'GTT' and 'Gt&t' are both on the map.
    if (name.replace(/[^a-z0-9]/gi, '').length < 4) {
      civicRefused.short += 1;
      continue;
    }
    // A landmark may not take a village's name - and the check is the one
    // the LOADER uses, on the key rather than on the raw name.
    //
    // They were two implementations of one rule reading two different
    // strings, and they disagreed on exactly one row. OpenStreetMap holds a
    // bus station called "42 Timehri" - a minibus route number and where it
    // goes. The raw name is not Timehri, so the importer kept it; the key
    // drops the leading number and is, so the loader threw it out. The CSV
    // said 966 pairs and the shop read 965, and the only way to find out
    // which was to go looking.
    //
    // This is the fault the whole book is about, one layer up: the thing
    // being compared has to be the thing that gets used.
    if (takesAVillagesName(name)) {
      civicRefused.village += 1;
      continue;
    }
    // A name that is only the kind of thing it is: a mandir called Mindir,
    // a church called Lutheran. There is one in every village and the word
    // does not say which.
    if (namesOnlyItsKind(landmarkKey(name))) {
      civicRefused.kindOnly += 1;
      continue;
    }

    let best: { place: string; km: number } | null = null;
    for (const m of markers) {
      const d = km(at, m.at);
      if (d > m.reach) continue;
      if (!best || d < best.km) best = { place: m.place, km: d };
    }
    if (!best) {
      civicRefused.unplaced += 1;
      continue;
    }

    const id = `${landmarkKey(name)}|${best.place}`;
    if (!id.startsWith('|')) {
      // THE STREET THIS BUILDING SAYS IT IS ON, kept raw and filed under the
      // SAME id as the row it belongs to.
      //
      // Keyed by name-and-place and not by name, which is the correction. The
      // first version filed it under the name, so one street went onto every
      // row of that name — and the Guyana Elections Commission, which the
      // book holds in two places, had Fort Street printed on both. Fort
      // Street is one of its offices. The other row was a confident wrong
      // answer about a building a mile away, produced by a gate that had just
      // been written to prevent exactly that.
      //
      // Filed here rather than above the placing, because `best.place` is
      // what makes the id, and the claim has to be attributed to the place
      // the building actually stands in.
      const claim = String((c.tags ?? {})['addr:street'] ?? '').trim();
      if (claim) {
        const said = claimedStreet.get(id) ?? new Set<string>();
        said.add(claim);
        claimedStreet.set(id, said);
      }
      const had = civicFound.get(id);
      if (!had || best.km < had.km) {
        civicFound.set(id, {
          name: landmarkKey(name),
          kind: civicKind(c.tags ?? {}),
          place: best.place,
          km: best.km,
          // WHERE THE BUILDING IS, which the first version of this threw
          // away. It wrote out only the village, and the village is what
          // prices the trip - but a chauffeur is not driving to a village,
          // he is driving to a gate. The node is the gate, the shop had it
          // in hand, and the card had nothing to show for it.
          at,
        });
      }
    }
  }

  console.log(`${markers.length} places · ${streets.length} ways · ${civic.length} landmarks`);
}

/**
 * The hand-kept ward corrections, read off disk.
 *
 * READING ONLY. The rule for applying them is `narrowWards` in
 * `street-wards.ts`, and it is there rather than here because this script has
 * top-level await and fetches from Overpass on a cache miss, so nothing in it
 * can be called from a test. The judgment lives where the suite can hand it
 * rows and read the answer; the script keeps the wiring.
 */
const wardsByHand = ((): WardsByHand[] => {
  const out: WardsByHand[] = [];
  if (!fs.existsSync(BY_HAND_WARDS)) return out;
  for (const line of fs.readFileSync(BY_HAND_WARDS, 'utf8').split(/\r?\n/)) {
    const row = line.trim();
    if (row === '' || row.startsWith('#') || row.startsWith('street,')) continue;
    // Through `parseCsv`, the shop's own reader, because the `why` column
    // holds commas and a rule about reading a CSV is not a rule to have two
    // of. The same note is on `civicByHand` above, which learnt it the hard
    // way.
    const cells = parseCsv(row)[0] ?? [];
    // Through `streetKey` so the file is written the way a person writes a
    // street — "Brickdam Street" — and matches a book that holds keys.
    const street = streetKey(cells[0] ?? '');
    const wards = (cells[1] ?? '')
      .split('|')
      .map((w) => w.trim())
      .filter(Boolean);
    if (!street || wards.length === 0) continue;
    out.push({ street, wards: new Set(wards), why: (cells[2] ?? '').trim() });
  }
  return out;
})();

const narrowed = narrowWards(
  [...found.values()].map((s) => ({ street: s.street, place: s.place })),
  wardsByHand,
);
for (const id of narrowed.drop) found.delete(id);

const rows = [...found.values()].sort((a, b) =>
  a.street === b.street ? a.km - b.km : a.street.localeCompare(b.street),
);

fs.writeFileSync(
  OUT,
  ['street,place,km_from_marker', ...rows.map((r) => `${r.street},${r.place},${r.km.toFixed(2)}`)].join(
    '\n',
  ) + '\n',
  'utf8',
);

const streetsWithTwo = new Set(
  rows.filter((r, i) => rows.some((o, j) => i !== j && o.street === r.street)).map((r) => r.street),
);

console.log('');
console.log(`  ${streetsSeen} named ways on the map, ${placesSeen} markers the tariff carries.`);
console.log(`  ${rows.length} street-and-place pairs written to ${OUT}`);
console.log(`  ${streetsWithTwo.size} street name(s) occur in more than one place — the shop will ask.`);
if (narrowed.dropped.length > 0) {
  console.log(
    `  ${narrowed.dropped.length} ward(s) dropped by hand from data/streets-by-hand.csv: ` +
      narrowed.dropped.join('; '),
  );
}
for (const stale of narrowed.unmatched) {
  console.log(`  WARNING data/streets-by-hand.csv: ${stale}`);
}
// --------------------------------------------------------------- landmarks

// A name in more than three places is a kind of building, not a landmark.
// Counted across the whole country rather than per tile, because that is
// where `Health Center` repeats.
// The hand-written ones, placed by the same rule as the rest when their
// village is left blank: the nearest priced marker within its own reach.
const byHandLandmarks = civicByHand();
const knownKinds = byHandKinds();
for (const extra of byHandLandmarks) {
  const key = landmarkKey(extra.name);
  if (!key) {
    console.log(`  landmarks-by-hand: "${extra.name}" leaves no usable name, skipped`);
    continue;
  }
  // The same two rules the mapped landmarks go through, so a row typed by
  // hand cannot put something in the CSV that the loader will throw out. The
  // 42 Timehri row is why: the importer and the loader checked different
  // things, the two counts disagreed, and the only way to find out which row
  // it was, was to go looking.
  if (takesAVillagesName(key)) {
    console.log(`  landmarks-by-hand: "${extra.name}" is a village the tariff prices, skipped`);
    continue;
  }
  if (namesOnlyItsKind(key)) {
    console.log(`  landmarks-by-hand: "${extra.name}" names only its kind, skipped`);
    continue;
  }
  let place = extra.place;
  if (!place) {
    let best: { place: string; km: number } | null = null;
    for (const z of tariff()) {
      const at = coordsFor(z.place);
      if (!at) continue;
      const d = km(extra.at, { lat: at.latitude, lon: at.longitude });
      if (d > reachFor(z.place)) continue;
      if (!best || d < best.km) best = { place: z.place, km: d };
    }
    if (!best) {
      console.log(
        `  landmarks-by-hand: "${extra.name}" has no priced place within reach, skipped`,
      );
      continue;
    }
    place = best.place;
    console.log(
      `  landmarks-by-hand: ${extra.name} -> ${best.place} (${best.km.toFixed(2)} km)`,
    );
  }
  // `by-hand` is still the answer where no kind has been written down, so a
  // row added tomorrow is not silently mis-tagged as something it is not.
  civicFound.set(`${key}|${place}`, {
    name: key,
    kind: knownKinds.get(key) ?? 'by-hand',
    place,
    km: 0,
    at: extra.at,
  });
  civicSeen += 1;
}

/**
 * THE GATE on a claimed street, and it throws away a fifth of what it is
 * given on purpose.
 *
 * `addr:street` is free text somebody typed, and the map holds what that
 * means: `#76 Housing Scheme`, `Palmyra Village`, `lot 107 No, 79 vilage`,
 * `Camp Street, / Charlotte Street & Regent Street`. Three tests, each one
 * answering a different way of being wrong:
 *
 *   ONE CLAIM PER ROW. Two buildings in the SAME village under the same
 *   name claiming different streets cannot both be right about that row, so
 *   it gets none. Buildings in DIFFERENT villages are no longer a conflict
 *   at all — `kingdom hall of jehovahs witnesses` says Cow Dam in one place
 *   and Norton Street in another, and both are true of the hall that is
 *   there. That is the point of keying by row and not by name.
 *
 *   IT HAS TO READ AS A STREET. `streetKey` returns nothing for a run of
 *   words with no street word in it, which is what refuses `Palmyra Village`
 *   and `Plantain Walk`.
 *
 *   THE STREET BOOK HAS TO KNOW IT, by one of four questions asked in order
 *   of how much they give away: the key as written, then the bare name, then
 *   the name with its village cut off, then the name misspelled. `Pincess
 *   Elizabeth Road` is answered by the last of those and used to be refused
 *   by it — the note that was here said a near-spelling match "would be the
 *   confident-wrong-answer fault in a new place", which was the right worry
 *   and the wrong conclusion: the SHOP already forgives that misspelling from
 *   a passenger, so refusing it here only made the two disagree. The rule is
 *   `nearestByName`, shared with the live lookup, and what it will not do is
 *   written out where it lives.
 *
 *   `Goodrick street` and `Jordon Road` are still refused and that is the
 *   honest answer about them: the book holds no near spelling of either,
 *   under any allowance. They are not misspellings of streets it has.
 *
 * NOT CHECKED: whether the street book files that street under the same
 * village. It was going to be a fourth test and the measurement killed it.
 * 29 of the 196 fail it and nearly all 29 are right: Skeldon Public Hospital
 * is on Public Road, and the street book holds `public road` in Kitty,
 * Moleson Creek and Overwinning because those are the Public Roads it has
 * walked. The street name is the map's answer about THAT building; the street
 * book's place list is about the street book's coverage. Testing one with the
 * other would have thrown away 29 correct streets to catch nothing.
 */
const streetsKnown = new Set([...found.values()].map((s) => s.street));

/**
 * A street tag that has the VILLAGE joined onto the end of it.
 *
 * `East Street, Cummingsburg`, `Stadium Road Providence`, `Princess Street
 * Lodge`, `Arapaima Street, East La Penitence`. The street book holds every
 * one of those streets; what it does not hold is the street with a place
 * stuck on the back, so a straight lookup refused ten real streets for a
 * reason that has nothing to do with the street.
 *
 * WHY IT IS NOT A PLAIN TRUNCATION, which was the first try and is too
 * loose. Dropping trailing words until something matches reaches `south
 * road` from `South Road & Shiv Chanderpaul Drive, Georgetown, Guyana` —
 * true, in that the building is on that corner, and arrived at by accident
 * through six words that were never a place. A rule that gets the right
 * answer for no reason gets a wrong one the same way.
 *
 * So the tail has to BE a place name, and the head has to BE a street the
 * street book holds. Both halves are checked against something real and
 * nothing is inferred.
 *
 * NOT `findZone`, WHICH IS WHAT I REACHED FOR FIRST AND IT WAS WRONG.
 * `findZone` searches a run of words for a place name INSIDE it, which is
 * right for reading what a passenger typed and wrong here: it answers
 * "found: Georgetown" for `Shiv Chanderpaul Drive Georgetown Guyana`, so the
 * tail test passed on five words that are mostly a street, the head came
 * back as `South Road &`, and the Ministry of Foreign Affairs was filed on
 * South Road — the exact accident the paragraph above says the rule must not
 * have. It was caught by reading the seven recovered rows, not by the gate.
 *
 * The test is now EXACT, against the tariff's own names and the runs of
 * words they begin with. The prefixes are what make `Stadium Road
 * Providence` and `Princess Street Lodge` work, because the tariff spells
 * those places `Providence East Bank` and `Lodge Housing Scheme` while a
 * person writing an address says Providence and Lodge.
 */
const placeNames = new Set<string>();
for (const z of tariff()) {
  const words = plain(z.place).split(' ').filter(Boolean);
  for (let n = 1; n <= words.length; n++) placeNames.add(words.slice(0, n).join(' '));
}

/**
 * A STREET WRITTEN THE WAY PEOPLE SAY IT, without its street-type word.
 *
 * Six ministries give their address as plain `Brickdam`, which is what
 * everybody in Georgetown calls that road. `dam` IS in the street-word list,
 * and `\bdam\b` cannot see one glued inside a single word, so
 * `streetKey('Brickdam')` returns nothing and the gate refused all six. The
 * street book is not at fault and needs no row: the map names the road
 * `Brickdam Street` on all of its segments and the book holds it correctly.
 * What was missing is that the gate never asked the bare-name question.
 *
 * THIS IS NOT A SUFFIX RULE, and the difference is the whole safety of it. A
 * rule that matched `dam` glued to the end of a word was measured and
 * rejected on this project before: of 1,554 road names in the cache only 4
 * end in a street word glued on, and such a rule puts Amsterdam, Springfield
 * and Palace at risk for nothing. This asks the opposite question — does the
 * book hold this name PLUS one street word? — so `amsterdam` reaches
 * something only if `amsterdam street` is a street the map recorded, in which
 * case reaching it is right.
 *
 * It is the same question `streetsFromBareName` asks of the live index, down
 * to sharing `isStreetTypeWord` so the vocabulary cannot drift. It cannot
 * call that function: the index is a database table the shop fills at boot
 * from the file this importer is still in the middle of writing, so the
 * in-run street set is the only honest thing to ask.
 *
 * EXACTLY ONE, or nothing. `10th` opens onto `10th avenue` and `10th street`
 * and is no answer for a column that holds one street.
 */
function streetFromItsBareName(raw: string): string {
  const said = String(raw ?? '')
    .toLowerCase()
    .replace(/[.,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Four characters is the floor `streetKey` and the live lookup both use: a
  // name shorter than that matches half the index by accident.
  if (said.length < 4) return '';
  const fits = new Set<string>();
  for (const street of streetsKnown) {
    if (!street.startsWith(`${said} `)) continue;
    const rest = street.slice(said.length).trim();
    if (rest !== '' && !rest.includes(' ') && isStreetTypeWord(rest)) fits.add(street);
  }
  return fits.size === 1 ? [...fits][0]! : '';
}

function streetWithoutItsVillage(raw: string): string {
  const words = String(raw ?? '')
    .replace(/,/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  // From the longest tail down, so `East La Penitence` is tried before `La
  // Penitence` and `Penitence`. One word of street has to be left standing.
  for (let take = words.length - 1; take >= 1; take--) {
    const tail = plain(words.slice(words.length - take).join(' '));
    if (!placeNames.has(tail)) continue;
    const head = streetKey(words.slice(0, words.length - take).join(' '));
    if (head && streetsKnown.has(head)) return head;
  }
  return '';
}

const streetFor = new Map<string, string>();
const streetRefused = { many: 0, notAStreet: 0, notInTheBook: 0 };
const streetRecovered = { village: 0, bare: 0, spelling: 0 };
for (const [id, claims] of claimedStreet) {
  if (claims.size > 1) {
    streetRefused.many += 1;
    continue;
  }
  const raw = [...claims][0] ?? '';
  let sk = streetKey(raw);
  if (!sk || !streetsKnown.has(sk)) {
    // Before refusing it, two more questions. Both ways of failing above land
    // here, because `lot 54 crown street line path c skeldon` fails the
    // second test and `Brickdam` the first, and both rules are worth asking
    // in either case.
    //
    // THE BARE NAME FIRST, because it is the stricter of the two: it asks the
    // book for this exact name plus one street word and takes nothing else,
    // where the village rule rewrites the name before looking it up.
    const bare = streetFromItsBareName(raw);
    const village = bare ? '' : streetWithoutItsVillage(raw);
    // AND THE SPELLING LAST, because it is the loosest of the three: it is
    // the only one that accepts a name the book does not hold at all. The
    // other two rewrite the name and then demand an exact row.
    //
    // ONE LOOSENESS AT A TIME. This is asked of the claim as written, never
    // of the head the village rule produced, because a spelling allowance on
    // a name that was already cut down is two guesses stacked and no way to
    // tell which one went wrong.
    //
    // `nearestByName` is the shop's own rule, moved out of `nearestKnownStreet`
    // so both can read it. Its guards and their measurements are written out
    // there; what matters here is that a street the shop would recognise from
    // a passenger is now a street the gate accepts from the map.
    const spelled = bare || village ? '' : nearestByName(sk, streetsKnown);
    const shorter = bare || village || spelled;
    if (shorter) {
      if (bare) streetRecovered.bare += 1;
      else if (village) streetRecovered.village += 1;
      else streetRecovered.spelling += 1;
      sk = shorter;
    } else {
      if (!sk) streetRefused.notAStreet += 1;
      else streetRefused.notInTheBook += 1;
      continue;
    }
  }
  // A comma would split the row into the wrong columns, and the loader reads
  // this file by splitting on commas. Nothing in the street book carries one
  // today; this is here so that the day one does, the street is dropped
  // rather than the whole row silently shifted by a column.
  if (sk.includes(',')) {
    streetRefused.notAStreet += 1;
    continue;
  }
  streetFor.set(id, sk);
}

const civicRows = [...civicFound.values()];
const spread = new Map<string, number>();
for (const r of civicRows) spread.set(r.name, (spread.get(r.name) ?? 0) + 1);
const tooWide = [...spread.entries()].filter(([, n]) => n > TOO_MANY_PLACES);
const civicKept = civicRows
  .filter((r) => (spread.get(r.name) ?? 0) <= TOO_MANY_PLACES)
  .sort((a, b) => (a.name === b.name ? a.km - b.km : a.name.localeCompare(b.name)));

fs.writeFileSync(
  CIVIC_OUT,
  [
    'landmark,kind,place,km_from_marker,lat,lon,street',
    ...civicKept.map(
      (r) =>
        `${r.name},${r.kind},${r.place},${r.km.toFixed(2)},` +
        `${r.at.lat.toFixed(5)},${r.at.lon.toFixed(5)},` +
        `${streetFor.get(`${r.name}|${r.place}`) ?? ''}`,
    ),
  ].join('\n') + '\n',
  'utf8',
);

const civicWithTwo = new Set(
  civicKept.filter((r) => (spread.get(r.name) ?? 0) > 1).map((r) => r.name),
);

console.log('');
console.log(`  ${civicSeen} civic landmark(s) on the map inside the tiles.`);
console.log(
  `  refused: ${civicRefused.unplaced} outside every marker's reach, ` +
    `${civicRefused.village} named after a village the tariff prices, ` +
    `${civicRefused.kindOnly} named only after the kind of thing they are, ` +
    `${civicRefused.short} too short to be a name, ` +
    `${civicRefused.abroad} across the border.`,
);
if (tooWide.length > 0) {
  const say = tooWide.sort((a, b) => b[1] - a[1]);
  console.log(
    `  ${say.length} name(s) dropped for meaning more than ${TOO_MANY_PLACES} places: ` +
      say.slice(0, 6).map(([n, c]) => `${n} (${c})`).join(', ') +
      (say.length > 6 ? ', ...' : ''),
  );
}
const withStreet = civicKept.filter((r) => streetFor.has(`${r.name}|${r.place}`));
console.log(
  `  ${new Set(withStreet.map((r) => r.name)).size} name(s) carry the street the map says ` +
    `they stand on, on ${withStreet.length} row(s).`,
);
console.log(
  `  of those, ${streetRecovered.bare} were written without their street word, ` +
    `${streetRecovered.village} had the village joined onto the street name, and ` +
    `${streetRecovered.spelling} were spelled wrong.`,
);
console.log(
  `  refused a street: ${streetRefused.many} claim more than one, ` +
    `${streetRefused.notAStreet} do not read as a street name, ` +
    `${streetRefused.notInTheBook} name a street the street book does not hold.`,
);
console.log(`  ${civicKept.length} landmark-and-place pairs written to ${CIVIC_OUT}`);
console.log(`  ${civicWithTwo.size} landmark name(s) occur in more than one place — the shop will ask.`);

console.log('');
console.log('  Nothing is applied. Read it, then commit it: the shop loads it at boot');
console.log('  for streets nobody has delivered to yet, and a real delivery outranks it.');
