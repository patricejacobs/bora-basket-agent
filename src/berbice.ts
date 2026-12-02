/**
 * Prices the Berbice road into the tariff: Mahaicony to Moleson Creek.
 *
 *     npm run berbice
 *
 * **Taxi fares only.** One table has always priced two different things —
 * the fare on a trip and the charge on a delivery — and that held while the
 * tariff reached only as far as an associate could go and come back. Berbice
 * does not: Moleson Creek is a 190 km drive each way. So every row this
 * writes carries `taxi` in a fourth column, fares read them and the delivery
 * charge does not.
 *
 * **The rate is the tariff's own.** Georgetown is $500 at 2 km from
 * Stabroek and Mahaicony is $5,000 at 47 km, which is $100 a kilometre. The
 * new fares continue that line rather than starting a new one, so there is
 * no step at Mahaicony where the same road suddenly costs a different rate.
 * Change PER_KM and run it again; nothing else needs touching.
 *
 * It is worth knowing what that rate is NOT. A three-and-a-half hour run to
 * Corriverton usually costs less per kilometre than a twenty-minute one, so
 * a flat continuation is the simple answer rather than the right one. It is
 * one number in this file when somebody decides otherwise.
 *
 * **The places come from the map**, not from memory: `data/coast-to-moleson-
 * creek.csv`, which is every settlement OpenStreetMap carries within 2.5 km
 * of the through road, in order, Guyana only. The file this writes into says
 * of itself "WRITTEN FROM GENERAL KNOWLEDGE, NOT FROM A SURVEY" — these rows
 * are the survey.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseZones, loadZones, findZone, stretchOfBand, type Zone } from './zones.ts';
import { meansTwoPlaces } from './two-places.ts';

/**
 * Dollars per ROAD kilometre. The tariff's own rate, measured.
 *
 * $100 was first taken from two places measured as the crow flies —
 * Georgetown at 2 km and Mahaicony at 47 — which happened to give the same
 * figure. It is also what the existing tariff works out at per ROAD
 * kilometre: across its 51 places beyond 25 km, the median is $100 exactly.
 * So the rate did not change when the basis did; only the distances did,
 * and they are the honest ones now.
 *
 * It does move the money, because the road is longer than the line. The
 * drive to Moleson Creek is 184 km and the crow flies 158, so a fare
 * measured the old way was charging for three quarters of the journey.
 */
const PER_ROAD_KM = 100;

/** Fares are round hundreds everywhere else in this file. */
const ROUND_TO = 100;

const TARIFF = path.resolve('./data/delivery-zones.csv');

/**
 * Where the hand-written tariff ends and this file's output begins.
 *
 * Everything below it is replaced on every run. Appending instead left two
 * generated blocks in the file the first time a rate changed, and left the
 * old figures in place: the names were already priced, so the second run
 * skipped them and wrote a second header with nothing under it. A generated
 * section that cannot be regenerated is not generated, it is just pasted.
 */
const MARK = '# >>>>>> priced by npm run berbice — everything below is regenerated';

/**
 * A road, where its pricing stops today, and the bands beyond that.
 *
 * `from` is the furthest place on that road the tariff already prices, and
 * its distance is measured from the map rather than assumed. Each road
 * continues from its OWN edge, which is what "the same way" means — and
 * worth knowing, it does not give the two roads the same money per
 * kilometre, because the two edges are not on the same line. Mahaicony is
 * $5,000 at 47 km, which is $100 a kilometre from Georgetown. Moblissa is
 * $5,000 at 80 km, which is $56. The Linden highway has always been priced
 * as one flat band rather than by distance, so continuing it from its own
 * edge prices Linden at $6,000 while New Amsterdam, five kilometres further
 * out on the other road, is $9,800. That is in the tariff as it stands, not
 * something added here, and it is one line in this file to change.
 *
 * `corridor` matters as much as the money: two places on different
 * corridors are treated as opposite directions out of Georgetown and have
 * their fares ADDED. Each leg carries the corridor of the road it continues,
 * so a trip along it is the difference between two points on one road.
 */
type Leg = {
  key: string;
  villages: string;
  /**
   * The first kilometre of this road the leg is allowed to price, as the
   * crow flies — a filter, not money.
   *
   * Every fare is on one line from Georgetown, but each leg only prices
   * what lies past the end of its own road. Without this, Linden reached
   * back down the highway and re-priced the East Bank hamlets below
   * Soesdyke, which have a band of their own and nothing to do with Linden.
   */
  beyondKm: number;
  /** Where the end of the priced road is, for the log line. */
  beyondPlace: string;
  corridor: string;
  /**
   * `flat` prices every place in the band alike, instead of by its own
   * distance.
   *
   * A town is one price. Priced individually, Linden's wards came out
   * between $9,100 and $9,300 — two hundred dollars apart over two
   * kilometres of the same town — and the tariff treats candidates of
   * DIFFERENT prices as an ambiguity it has to ask about. So a customer on
   * a street the map puts near both MacKenzie and Amelia's Ward would have
   * been asked which, to settle $200, about a town whose wards face each
   * other across one bridge.
   */
  bands: { upTo: number; zone: string; flat?: number }[];
  /**
   * Places on this road that the map does not hold as settlements.
   *
   * Wisroc and Blueberry Hill are two of Linden's own housing schemes and
   * neither is in OpenStreetMap as a village, ward or hamlet — so the
   * survey, which reads place nodes, cannot see them. What the map does
   * hold is the things named after them: Wisroc Health Centre, Blueberry
   * Hill School, Wismar Hospital Blueberry Hill. Their coordinates come
   * from those, in data/places-by-hand.csv, with the source written down.
   *
   * Priced by the same bands as everything else on the leg. For Linden that
   * is one flat figure, so the distance only has to be good enough to put
   * them in the town — and it is good to a few hundred metres.
   */
  byHand?: string[];
};

const LEGS: Leg[] = [
  {
    key: 'berbice',
    villages: './data/coast-to-moleson-creek.csv',
    beyondKm: 47.2,
    beyondPlace: 'Mahaicony',
    corridor: 'East Coast Demerara',
    // By ROAD kilometre, and split where the river is.
    //
    // These were straight-line thresholds, and a straight line does not
    // know about the Berbice river: New Amsterdam, Canje, Cumberland and
    // Smythfield all came out labelled "West Coast Berbice" while sitting
    // on the far bank. The band is not decoration — it is what prints on
    // the receipt and on the associate's card, and an associate sent to
    // "West Coast Berbice, New Amsterdam" would be right to wonder which.
    //
    // D'Edward and Rosignol are the last villages on the west bank, at
    // about 100 road km; Treumeit and Canje are the first on the east, at
    // about 107.
    bands: [
      { upTo: 80, zone: 'West Coast Berbice near' },
      { upTo: 103, zone: 'West Coast Berbice' },
      { upTo: 118, zone: 'New Amsterdam and Canje' },
      { upTo: 140, zone: 'Corentyne near' },
      { upTo: 165, zone: 'Corentyne' },
      { upTo: 999, zone: 'Corentyne far' },
    ],
    // The West Coast Berbice Bush Lot, which the survey never saw.
    //
    // There are four Bush Lots. The corridor survey found the Corentyne one
    // at 120 km and the tariff disambiguated it into `Bush Lot Corentyne`
    // and `Bush Lot Farm` - and the WEST COAST BERBICE one, which
    // OpenStreetMap tags place=town and which has twenty-six street names
    // within three kilometres, was not in the survey at all and so was
    // never priced.
    //
    // What that cost was not a missing fare. The street importer resolves a
    // map node's name through the tariff, so a node called `Bush Lot` with
    // no West Coast Berbice name to land on was being handed whichever
    // namesake the matcher reached - a village forty-three kilometres away
    // on the Corentyne at $13,400 against this one's own distance. Its
    // streets are the ones that came back filed under Kildonan Ketting and
    // Armadale.
    byHand: [
      'Bush Lot West Coast Berbice',
      // Two more names that meant two places. `Retrieve` meant the Linden
      // ward above - which is why that one now carries `Linden` - and a
      // passenger at the Retrieve in West Coast Berbice was quoted the
      // town's flat $10,800 for a village eighty-two kilometres from it.
      'Retrieve West Coast Berbice',
      'Rising Sun New Amsterdam and Canje',
      // And a village the tariff did not carry at all. The map holds one
      // Sisters and it is this one, a town up the Canje with its own post
      // office; the tariff carried a West Bank Demerara Sisters at $4,000 and
      // was lending it this coordinate by fall-through. The street importer
      // had already filed "east berbice road" under the West Bank village.
      'Sisters Canje',
      // THE CANJE GAP. Four villages between No. 23 Dunrobin and No. 33 East
      // Lothian - both priced, 3.7 road km apart - that the survey never saw,
      // because `coast-villages.mjs` asks the map for city, town, village,
      // hamlet, suburb and neighbourhood, and these four are tagged
      // `locality`. Their neighbours either side are `hamlet`.
      //
      // Reported as "do the no. 25 industry one": `no. 25 industry` was
      // answering Industry on the East Coast, $1,000, for a village ninety-
      // four kilometres away.
      //
      // `locality` is not simply added to that query. OpenStreetMap uses it
      // for any named spot with no population, and 36 of them sit within
      // 2.5 km of this road - a survey change, and its own pass. These four
      // are named villages in a measured gap, placed by hand in
      // data/places-by-hand.csv with the coordinates the map gives them.
      'No. 25 Industry',
      'No. 27 Hammersmith',
      'No. 29 Mervil',
      'No. 31 Cheswick',
      // AND TWO WHOSE NAMES BELONG TO SOMEWHERE ELSE. `no. 6 or prospect`
      // answered Prospect on the East Bank, $1,600, for a village 92 km away
      // up the Canje; `no. 16 or belladrum` did the same to Belladrum on the
      // West Coast Berbice, 37 km out.
      //
      // They cannot be added under the map's own names: `namesFor` reduces
      // "No. 6 or Prospect" to "Prospect", which is already a priced village,
      // and the generator refuses a row that changes an answer already given.
      // So they take the tariff's own way of saying WHICH one - a county on
      // the end, as Kingston Corentyne and Hope West Coast Berbice do, and as
      // their own neighbours Hermitage Canje, East Canje and Voorburg Canje
      // already do on this same road.
      //
      // The map's names reach them through the landmark book.
      'Prospect Canje',
      'Belladrum Canje',
      // AND THE REST OF THE LINE BELLADRUM WAS ON. The audit of it found the
      // fault was not the village but WHICH village: Belladrum Canje was
      // right on every count, and alone on a line where 17 of 20 named
      // places had no price - four of them within 1.2 km.
      //
      // It reached the worklist only because its name collides with a priced
      // village, so it showed up as a WRONG answer; its neighbours answer
      // "never heard of it", which is honest, so they never showed up at
      // all. A bias in how the work was chosen, not a measurement.
      //
      // These take their alias names, as No. 11 or Treumeit does: `namesFor`
      // splits on " or " and the number alone is never a place, so the row is
      // Tapinsburg and the map's own spelling still reaches it through the
      // matcher's tolerance for leftover words.
      'No. 12 or Tapinsburg',
      'No. 18 or Wilhelmina',
      'No. 20 or Promised Land',
      'No. 22 or Retmeyer',
    ],
  },
  {
    key: 'linden',
    villages: './data/highway-to-linden.csv',
    // Only past the end of the priced highway. Moblissa is not a place node
    // in the map, so its distance comes from the things that are: the
    // Moblissa health centre at 80.3 km and the Moblissa river at 81.3.
    beyondKm: 80.3,
    beyondPlace: 'Moblissa',
    corridor: 'East Bank Demerara',
    // One town, one price: the line from Georgetown at Linden's own road
    // distance, 107.4 km. The wards and the few places around them are all
    // within three kilometres of it, and charging them apart only bought
    // ambiguity — see the band's own note above.
    // One town, one price — and a ceiling on it.
    //
    // The flat fare is right for the town and wrong for everything past it.
    // Linden's wards run from Bamia at 95 road km to Washer Pond at 111, all
    // of them within about three kilometres of the town's own 107.4, and
    // charging them apart only bought ambiguity: a street the map puts near
    // both MacKenzie and Amelia's Ward would have been asked which, to
    // settle two hundred dollars, about a town whose wards face each other
    // across one bridge.
    //
    // But `upTo: 999` meant the flat fare also covered the river road south
    // out of Wismar, and Three Friends is 119.7 road km against the town's
    // own 107.4. Carried on the town's price that is twelve kilometres
    // driven for nothing — $1,200 of somebody's fuel at the $100 a kilometre
    // everything else here is priced at.
    //
    // So the town stops at 117, which is as near the middle of that gap as
    // the two ends allow: 2.5 km above the furthest ward and 2.7 km below
    // Three Friends. Past it a place pays for its own distance like every
    // other leg.
    //
    // The ceiling was 115 first, which was wrong by the width of the margin
    // it left. The furthest ward is NOT Washer Pond at 111.1 — it is Wismar
    // Housing Scheme at 114.5, which left six hundred metres of room. And
    // that is the loosest coordinate of the sixteen: it is the only ward
    // whose point comes from the middle of a constituency naming three of
    // them, so it is the one most likely to move when the map improves. A
    // band edge should not sit inside the error of the measurement that
    // decides which side of it a place falls on.
    bands: [
      { upTo: 117, zone: 'Linden', flat: 10800 },
      { upTo: 999, zone: 'Linden far' },
    ],
    // Linden's wards, which the map holds as the town's own admin_level=8
    // constituency boundaries and as the schools and clinics named after
    // them - never as place nodes, which is why the corridor survey arrived
    // with nine names and without Christianburg, one of the three townships
    // the town is made of. Surveyed by scripts/linden-wards.mjs; the
    // evidence for each is in data/linden-wards.csv and the coordinates in
    // places-by-hand.csv beside the two that were already there.
    //
    // Richmond Hill, Canvas City, Rainbow City, Winners Valley, Old England,
    // Block 22, Fair's Rest, Lichfield and the Industrial Area are NOT here.
    // Linden knows them and the map does not - no boundary, no school, no
    // clinic, no node - and a coordinate typed from memory is worse than a
    // missing one, because a missing one asks.
    byHand: [
      'Wisroc',
      'Blueberry Hill',
      'Christianburg',
      'Victory Valley',
      'Wismar Hill',
      'One Mile',
      'Half Mile',
      'Silvertown',
      'Green Valley',
      'Retrieve Linden',
      'Kara Kara',
      'Bamia',
      'Watooka',
      'Speightland',
      'Wismar Housing Scheme',
      'Washer Pond',
      // Not a ward of Linden but a village down the river road past Wismar,
      // and here for a reason the wards are not: the matcher was answering
      // "Three Friends" with TWO Friends on the East Coast Demerara, which
      // is two letters apart and the whole width of the country. That is a
      // near spelling covering the whole address, so the rule that stopped
      // Canvas City from becoming Kitty cannot help — only the village
      // itself being in the tariff settles it, because an exact name wins
      // before any spelling is considered. It is priced by its own distance
      // in the band above, not at the town's flat fare.
      'Three Friends',
    ],
  },
];

type Village = {
  name: string;
  km: number;
  priced: boolean;
  roadKm?: number;
  /**
   * Where it is, which both readers had and both threw away.
   *
   * The band was decided from road kilometres alone, and that cannot tell
   * going SOUTH from going EAST - see `bandFor`.
   */
  at?: { lat: number; lon: number };
};

const BY_HAND = path.resolve('./data/places-by-hand.csv');

/**
 * Road distance from Georgetown, per place, from both files that hold one.
 *
 * `road-distances.csv` is the older review of 149 places; the 168 the
 * routing script measured are in `road-distances-added.csv`. Neither was
 * written from memory: an invented coordinate put Mahaicony at 44 road km
 * against the 57 the review records, which is why the measuring is a script.
 */
function roadDistances(): Map<string, number> {
  const out = new Map<string, number>();
  const take = (file: string, at: number): void => {
    const where = path.resolve(file);
    if (!fs.existsSync(where)) return;
    for (const line of fs.readFileSync(where, 'utf8').split(/\r?\n/).slice(1)) {
      const cells = line.split(',');
      const place = (cells[0] ?? '').trim().toLowerCase();
      const km = Number(cells[at]);
      if (place && Number.isFinite(km) && km > 0 && !out.has(place)) out.set(place, km);
    }
  };
  take('./data/road-distances.csv', 4);
  take('./data/road-distances-added.csv', 2);
  return out;
}

const ROAD = roadDistances();

/** Georgetown's own road distance, which is where the line starts. */
const TOWN_ROAD_KM = 4.4;

/** Straight-line kilometres from Stabroek, which is where the tariff is measured from. */
function kmFromTown(lat: number, lon: number): number {
  const R = 6371;
  const from = { lat: 6.8077, lon: -58.1622 };
  const dLat = ((lat - from.lat) * Math.PI) / 180;
  const dLon = ((lon - from.lon) * Math.PI) / 180;
  const l1 = (from.lat * Math.PI) / 180;
  const l2 = (lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(l1) * Math.cos(l2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/**
 * The leg's hand-placed places, located from the things named after them.
 *
 * Read from the file rather than written here, so the coordinate and the
 * reason for it sit together and can be checked.
 */
function byHandFor(leg: Leg): Village[] {
  if (!leg.byHand || leg.byHand.length === 0) return [];
  if (!fs.existsSync(BY_HAND)) {
    throw new Error(`${BY_HAND} is missing, and ${leg.key} names places that need it`);
  }
  const wanted = new Set(leg.byHand.map((n) => n.toLowerCase()));
  const out: Village[] = [];
  for (const line of fs.readFileSync(BY_HAND, 'utf8').split(/\r?\n/)) {
    const row = line.trim();
    if (row === '' || row.startsWith('#') || row.startsWith('place,')) continue;
    const cells = row.split(',');
    const name = (cells[0] ?? '').trim();
    if (!wanted.has(name.toLowerCase())) continue;
    const lat = Number(cells[1]);
    const lon = Number(cells[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({ name, km: kmFromTown(lat, lon), priced: false, at: { lat, lon } });
    wanted.delete(name.toLowerCase());
  }
  if (wanted.size > 0) {
    throw new Error(
      `${leg.key} names ${[...wanted].join(', ')} by hand, and data/places-by-hand.csv has no row for them`,
    );
  }
  return out;
}

function read(leg: Leg): Village[] {
  const where = path.resolve(leg.villages);
  if (!fs.existsSync(where)) {
    throw new Error(`${where} is missing — run the survey for ${leg.key} first`);
  }
  const lines = fs.readFileSync(where, 'utf8').split(/\r?\n/).slice(1).filter(Boolean);
  return lines.map((line) => {
    const cells = line.split(',');
    const lat = Number(cells[6]);
    const lon = Number(cells[7]);
    return {
      name: (cells[1] ?? '').trim(),
      km: Number(cells[3] ?? 0),
      priced: (cells[5] ?? '').trim() === 'yes',
      ...(Number.isFinite(lat) && Number.isFinite(lon) ? { at: { lat, lon } } : {}),
    };
  });
}

/** What a car to this village costs, continuing the tariff's own line. */
export function fareAt(roadKm: number, perKm = PER_ROAD_KM): number {
  const beyond = Math.max(0, roadKm - TOWN_ROAD_KM);
  const raw = 500 + beyond * perKm;
  return Math.round(raw / ROUND_TO) * ROUND_TO;
}

/**
 * This village's road distance, if the one on file can actually be its own.
 *
 * The distances are keyed by NAME, and Guyana repeats names. Friendship in
 * Berbice took the Friendship on the East Coast's 18.4 km and was priced
 * $1,900 for a trip of a hundred and twenty — a figure a chauffeur would
 * have had to argue about at a kerb. Adventure and Bush Lot the same.
 *
 * The survey measured each village as the crow flies when it found it, so
 * the two numbers have to agree about roughly where the place is: a road is
 * never shorter than the line, and on these corridors it runs about a fifth
 * longer. Anything outside that belongs to somewhere else of the same name,
 * and this returns nothing rather than a figure — an unpriced village asks
 * a question, and a wrongly priced one does not.
 */
/**
 * Which stretch of road a village is on, for a name that needs saying twice.
 *
 * The same thresholds the bands use, and the same idea the hand-written
 * tariff already had: Golden Grove East Coast and Golden Grove East Bank
 * are $800 apart and a customer who writes only "Golden Grove" is asked
 * which one.
 */
const REGIONS = [
  'East Coast',
  'West Coast Berbice',
  'Canje',
  'Corentyne',
  'Linden Highway',
];

// The names that mean two places now live in src/two-places.ts, because this
// file held seven of them and scripts/road-distances.mjs held twelve under
// another name - and the two do different halves of one job. See that file
// for why a name on one list and not the other silently keeps a village on
// the wrong fare and reports nothing.

/** A measured distance for this exact name, or nothing. */
function saneKm(name: string, straightKm: number): number | undefined {
  const km = ROAD.get(name.toLowerCase());
  if (km === undefined) return undefined;
  if (straightKm > 1) {
    const ratio = km / straightKm;
    if (ratio < 0.9 || ratio > 2) return undefined;
  }
  return km;
}

function roadKmFor(v: Village): number | undefined {
  const km = [v.name, ...namesFor(v.name)]
    .map((n) => ROAD.get(n.toLowerCase()))
    .find((found) => found !== undefined);
  if (km === undefined) return undefined;
  if (v.km > 1) {
    const ratio = km / v.km;
    if (ratio < 0.9 || ratio > 2) return undefined;
  }
  return km;
}

/**
 * Where the Corentyne starts, going east.
 *
 * The Canje runs SOUTH out of New Amsterdam and the Corentyne coast runs
 * EAST, and a band made of road kilometres cannot tell the two apart: going
 * up a river adds kilometres without going anywhere near the coast. So
 * `Sisters Canje` came out at 120.6 road km, three kilometres past where the
 * New Amsterdam band ends, and was labelled `Corentyne near` - a village up
 * the Canje, priced correctly and signposted to the wrong river.
 *
 * It is the same fault the bands above already carry a warning about: "a
 * straight line does not know about the Berbice river". Road kilometres do
 * not know either.
 *
 * MEASURED, and the margins stated, because longitude cannot separate these
 * two roads in general. Around -57.39 to -57.41 they run side by side and
 * interleave: Marysburg is Canje at -57.4036 and Gibraltar is Corentyne at
 * -57.4015, forty metres apart in longitude and on different roads. What
 * this cut does is separate the FAR CANJE from the coast, where there is
 * room for it:
 *
 *   westmost genuine Corentyne place   Gibraltar       -57.4015
 *   this cut                                           -57.4500
 *   the village it is for              Sisters Canje   -57.5511
 *
 * Five kilometres of clearance on one side and eleven on the other. It is
 * not a general answer to the interleaving and is not meant as one.
 */
const CORENTYNE_STARTS_EAST_OF = -57.45;

function bandFor(km: number, leg: Leg, at?: { lat: number; lon: number }): { zone: string; flat?: number } {
  let chosen = leg.bands[leg.bands.length - 1]!;
  for (const band of leg.bands) {
    if (km <= band.upTo) {
      chosen = band;
      break;
    }
  }

  // A place west of the cut is not on the Corentyne, whatever its road
  // distance says. The FARE is untouched - it is built from the kilometres
  // and the kilometres are right - and only the band moves, which is the
  // division of labour the call site already describes: one figure decides
  // the money, the band decides where somebody standing there actually is.
  if (at && /Corentyne/.test(chosen.zone) && at.lon < CORENTYNE_STARTS_EAST_OF) {
    const canje = leg.bands.find((b) => b.zone === 'New Amsterdam and Canje');
    if (canje) return canje;
  }

  return chosen;
}

/**
 * The names a customer might write, from one name on the map.
 *
 * The Corentyne's villages are numbered and most carry a second name, which
 * the map holds in one string: "No. 5 or Albion". Left whole it matches
 * nothing anybody would type, and reduced to the number alone it loses
 * Albion, which is how everyone says it. So both become rows at the same
 * fare — not an invented nickname, which is somebody else's decision, but
 * the two names the map itself records.
 */
export function namesFor(mapName: string): string[] {
  const parts = mapName
    .split(/\s+or\s+|\s*\/\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const out: string[] = [];
  for (const part of parts) {
    // A bare number is never a place name here, whatever the map calls it.
    //
    // Writing "No. 4" into the tariff made every address with a 4 in it a
    // candidate for a Corentyne village: "Lot 4 Diamond" came back as a
    // choice between No. 4 and No. 44, two hundred kilometres apart and
    // nine thousand dollars different. The matcher allows a letter of slack
    // per seven and a two-character name has none to spare — the same
    // reason numbered STREETS were given no slack at all.
    //
    // Where the number carries a name with it, the name is the row and the
    // whole form is a second one: "No. 15 Susannah" gives Susannah, which
    // is what somebody writes, and the full name, which is what the map
    // says.
    const stripped = part.replace(/^(?:no[.]?|number)[ ]*[0-9]+[ ]*/i, '').trim();
    if (!stripped) continue;
    // What is left after the number has to be a NAME. "Number 45 Village"
    // leaves "Village", which is no more a place than "No. 45" is: it
    // would answer to every village on the road.
    if (/^(village|farm|scheme|settlement|estate)$/i.test(stripped)) continue;
    out.push(stripped);
    if (stripped.toLowerCase() !== part.toLowerCase()) out.push(part);
  }

  const seen = new Set<string>();
  return out.filter((p) => {
    const key = p.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Whether adding this row would spoil a name the tariff already carries.
 *
 * The matcher is deliberately forgiving — it matches on sound and allows a
 * letter of slack per seven — so adding a name is not only adding a name.
 * It can make an existing one ambiguous, and an ambiguous place is a
 * question where there used to be a price. Two hundred new names went in
 * and "Diamond" started coming back as East Canje, nine thousand dollars
 * and a hundred kilometres away.
 *
 * So every candidate is tried before it is kept: with it in the tariff,
 * every name already priced must still find itself. One that breaks even a
 * single existing place is not worth the village it would add — a customer
 * who cannot get a price for Diamond is a worse outcome than one who has to
 * name a neighbouring village in Berbice.
 */
/**
 * Whether adding this row changes an answer the tariff already gives.
 *
 * The matcher is deliberately forgiving — it matches on sound, allows a
 * letter of slack per seven, and prefers a LONGER name — so adding a name
 * is not only adding a name. With East Canje in the tariff, "Diamond, East
 * Bank" came back as East Canje: the wrong side of the country and nine
 * thousand dollars different, while "Diamond" on its own stayed right.
 *
 * The test is NO CHANGE, not correctness. An earlier version of this guard
 * asserted what each probe ought to return and refused every candidate,
 * because "Kingston, Georgetown" already answers Georgetown and always has.
 * Whether that is right is a separate question and not this file's to
 * settle; what this file must not do is make it different.
 */
type Answer = string;

function answersFor(probes: string[]): Map<string, Answer> {
  const out = new Map<string, Answer>();
  for (const probe of probes) {
    const found = findZone(probe);
    out.set(probe, found.kind === 'found' ? found.match.place : found.kind);
  }
  return out;
}

/**
 * The probes: every place the way customers write it.
 *
 * Bare names are not enough, which is the whole lesson of East Canje — the
 * collision only appears once the corridor or a lot number is in front of
 * it, because that is when a longer name can win.
 */
function probesFor(base: Zone[]): string[] {
  const out: string[] = [];
  for (const z of base) {
    out.push(z.place);
    out.push(`${z.place}, ${z.corridor}`);
    out.push(`Lot 12 ${z.place}`);
  }
  // And the addresses that are not places, which must stay that way: a
  // tariff that starts pricing "by the big mango tree" has begun guessing.
  out.push('by the big mango tree');
  out.push('the yellow house by the mosque');
  out.push('behind the school');
  out.push('third gate after the church');
  return out;
}

function wouldChangeAnything(
  candidate: Zone,
  base: Zone[],
  probes: string[],
  before: Map<string, Answer>,
): string {
  loadZones(asCsv([...base, candidate]));
  for (const probe of probes) {
    const found = findZone(probe);
    const now = found.kind === 'found' ? found.match.place : found.kind;
    const was = before.get(probe);
    if (now === was) continue;
    return `"${probe}" was ${was}, becomes ${now}`;
  }
  return '';
}

/** A tariff back into the shape parseZones reads, so it can be loaded. */
function asCsv(zones: Zone[]): string {
  const out = ['place,zone,fee,taxi_only'];
  let corridor = '';
  for (const z of zones) {
    if (z.corridor !== corridor) {
      corridor = z.corridor;
      out.push(`# ---------------------------------------------------------------- ${corridor}`);
    }
    out.push(`${z.place},${z.zone},${z.fee},${z.taxiOnly ? 'taxi' : ''}`);
  }
  return out.join('\n');
}

function main(): void {
  // The hand-written part, with any previous output cut away. Read before
  // anything else, because every figure below is derived from it.
  const whole = fs.readFileSync(TARIFF, 'utf8');
  const cut = whole.indexOf(MARK);
  const byHand = (cut === -1 ? whole : whole.slice(0, cut)).replace(/\s*$/, '');
  fs.writeFileSync(TARIFF, `${byHand}\n`, 'utf8');

  const already = new Set(
    fs
      .readFileSync(TARIFF, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#') && !l.startsWith('place,'))
      .map((l) => l.split(',')[0]?.trim().toLowerCase())
      .filter(Boolean),
  );

  // The tariff as it stands, and what it answers today. Every candidate has
  // to leave all of that exactly as it is.
  const base = parseZones(fs.readFileSync(TARIFF, 'utf8'));
  const probes = probesFor(base);
  loadZones(asCsv(base));
  const before = answersFor(probes);

  type Row = { corridor: string; line: string; place: string; fee: number; km: number };
  const rows: Row[] = [];
  const kept: Zone[] = [];
  const notes: string[] = [];

  for (const leg of LEGS) {
    // What is already priced is read from the TARIFF, not from the village
    // list's own column. That column records what the tariff held when the
    // survey last ran, and it went stale the moment a rate changed and the
    // generated rows were cut to be rewritten — 181 Berbice villages
    // reported themselves priced into a tariff they were no longer in.
    const villages = [...read(leg), ...byHandFor(leg)]
      .filter((v) => v.km > leg.beyondKm && v.name)
      .sort((a, b) => a.km - b.km);

    const spoiled: string[] = [];
    let added = 0;

    const noRoadKm: string[] = [];

    for (const v of villages) {
      // The drive, not the line. A village with no measured road distance
      // is not priced at all rather than priced on the straight-line
      // figure: two bases in one column is how the Linden highway came to
      // disagree with the Berbice coast in the first place.
      //
      // Looked up under any of the village's names, because the measuring
      // was done against the tariff and the tariff holds the short ones:
      // the map calls it "No. 11 or Treumeit" and the tariff calls it
      // Treumeit, so the full name finds nothing.
      // Counted per village rather than per name.
      //
      // A village is looked up under every name it goes by, and only one of
      // them has to be measured. Reporting each name that missed listed
      // Rising Sun and Union as unpriced in the same run that priced them
      // both, which sends somebody measuring roads that are already
      // measured and hides the villages genuinely still missing.
      let placed = false;
      const unmeasured: string[] = [];

      for (const bare of namesFor(v.name)) {
        // A name somebody else already has becomes its own name plus its
        // road, measured from ITS own coordinates. Left bare it would take
        // the other place's distance — which is how Friendship in Berbice
        // came to be priced $1,900 for a hundred and twenty kilometres.
        // Taken by the hand-written tariff, or known to mean two places
        // whether anybody has claimed the bare name or not.
        const taken =
          already.has(bare.toLowerCase()) || meansTwoPlaces(bare);
        const bareKm = taken ? undefined : saneKm(bare, v.km);

        // Every road is tried rather than the one worked out from the
        // distance. The measuring script decides the region from its own
        // great-circle figure and this file has the survey's rounded one,
        // so a village sitting on a band boundary was looked for under
        // "Adventure Corentyne" while it had been measured as "Adventure
        // Canje". Asking all four costs nothing and cannot disagree.
        let long = '';
        let longKm: number | undefined;
        if (bareKm === undefined) {
          for (const region of REGIONS) {
            const tryName = `${bare} ${region}`;
            const km = saneKm(tryName, v.km);
            if (km !== undefined) {
              long = tryName;
              longKm = km;
              break;
            }
          }
        }

        // Last of all, the name the survey wrote, number and all.
        //
        // The Corentyne has TWO villages called Friendship: one at 119 km
        // and "No. 69 or Friendship" at 147. Naming them by their road
        // cannot separate them — both are Friendship Corentyne — and the
        // number is the only thing that can. A number on its own is no
        // name, which is why it is set aside everywhere else, but attached
        // to one it is exactly what the village is called out there.
        if (bareKm === undefined && longKm === undefined && v.name.toLowerCase() !== bare.toLowerCase()) {
          const full = v.name.replace(/ or /gi, ' ').trim();
          const km = saneKm(v.name, v.km);
          if (km !== undefined && !already.has(full.toLowerCase())) {
            long = full;
            longKm = km;
          }
        }

        const name = bareKm !== undefined ? bare : longKm !== undefined ? long : '';
        const km = bareKm ?? longKm;
        if (!name || km === undefined) {
          unmeasured.push(bare);
          continue;
        }
        if (already.has(name.toLowerCase())) {
          placed = true;
          continue;
        }

        // Banded on the very kilometres the fare is built from.
        //
        // The band used to be worked out before the name was, from
        // roadKmFor(v) — which looks the village up under its bare name and
        // for a repeated name finds the OTHER place, or nothing. So the
        // Corentyne Adventure was charged for its own 131 km and labelled
        // "New Amsterdam and Canje" off the 118 of the straight line: the
        // right money under a heading that says somewhere else. One figure
        // decides both, and they cannot disagree.
        const band = bandFor(km, leg, v.at);
        const zone = band.zone;
        const fee = band.flat ?? fareAt(km);
        const candidate: Zone = {
          place: name,
          zone,
          fee,
          taxiOnly: true,
          // The trunk is the leg's - the road this village is at the end of,
          // which is what its fare is built along. The stretch comes from the
          // band, which is where somebody standing there actually is: the
          // Corentyne, not "East Coast Demerara".
          corridor: leg.corridor,
          stretch: stretchOfBand(zone),
        };
        const breaks = wouldChangeAnything(candidate, [...base, ...kept], probes, before);
        if (breaks) {
          spoiled.push(`${name} (${breaks})`);
          placed = true;
          continue;
        }
        placed = true;
        already.add(name.toLowerCase());
        kept.push(candidate);
        added += 1;
        rows.push({
          corridor: leg.corridor,
          place: name,
          fee,
          km: v.km,
          line: `${name},${zone},${fee},taxi`,
        });
      }

      if (!placed && unmeasured.length > 0) {
        const say = unmeasured[0] as string;
        if (!noRoadKm.includes(say)) noRoadKm.push(say);
      }
    }

    const skipped = villages.filter((v) => namesFor(v.name).length === 0);
    if (noRoadKm.length > 0) {
      notes.push(`  ${noRoadKm.length} not priced, with no measured road distance:`);
      notes.push(`    ${noRoadKm.slice(0, 14).join(', ')}${noRoadKm.length > 14 ? ', ...' : ''}`);
      notes.push('    run npm run distances, then this again');
    }
    notes.push(
      `${leg.key}: ${added} row(s) from ${villages.length - skipped.length} village(s) ` +
        `past ${leg.beyondPlace}, priced at $${PER_ROAD_KM}/road km on the line from ` +
        `Georgetown ($500 at ${TOWN_ROAD_KM} road km)`,
    );
    if (spoiled.length > 0) {
      notes.push(`  ${spoiled.length} refused, for changing an answer already given:`);
      for (const line of spoiled.slice(0, 20)) notes.push(`    ${line}`);
      if (spoiled.length > 20) notes.push(`    ... and ${spoiled.length - 20} more`);
    }
    if (skipped.length > 0) {
      notes.push(`  ${skipped.length} skipped, named by a number alone and nothing else:`);
      notes.push(`    ${skipped.map((v) => v.name).join(', ')}`);
    }
  }

  // Put the real tariff back, so nothing downstream is left holding the
  // trial copy the guard has been loading and reloading.
  loadZones(fs.readFileSync(TARIFF, 'utf8'));

  for (const note of notes) console.log(note);

  if (rows.length === 0) {
    console.log('');
    console.log('nothing to add — every village on these roads is already priced');
    return;
  }

  // Grouped under the section headings the parser reads corridors from.
  const byCorridor = new Map<string, Row[]>();
  for (const row of rows) {
    const held = byCorridor.get(row.corridor) ?? [];
    held.push(row);
    byCorridor.set(row.corridor, held);
  }

  const out: string[] = [
    '',
    MARK,
    '# ================================================================',
    '# TAXI FARES ONLY — the fourth column says so, and the delivery',
    '# charge skips every row that carries it. Moleson Creek is a 190 km',
    '# drive each way: a car can be sent, a bag of rice cannot.',
    '#',
    `# Priced at $${PER_ROAD_KM} the ROAD kilometre on one line from`,
    `# Georgetown ($500 at ${TOWN_ROAD_KM} road km), which is what the existing`,
    '# tariff already works out at: across its 51 places beyond 25 km, the',
    '# median is $100 a road kilometre exactly.',
    '#',
    '# Distances are the DRIVE, from a router, in data/road-distances.csv and',
    '# road-distances-added.csv. Measured as the crow flies, Moleson Creek is',
    '# 158 km and the drive is 184, so the old basis charged for three',
    '# quarters of the journey.',
    '#',
    '# Each leg prices only what lies past the end of its road:',
    ...LEGS.map((leg) => `#   ${leg.key}: everything past ${leg.beyondPlace}`),
    '#',
    '# Both roads are on the one line from Georgetown, so they agree with',
    '# each other: Linden at 90 km and New Amsterdam at 95 are $9,300 and',
    '# $9,800. It does leave a step on the highway itself — Moblissa at 80 km',
    '# is still $5,000, because that band was always flat rather than priced',
    '# by distance — and re-pricing it is a separate decision about places',
    '# the map does not carry as settlements.',
    '#',
    '# Places and distances from OpenStreetMap, not from memory: every',
    '# settlement within 2.5 km of the through road, Guyana only, ordered by',
    '# distance from Georgetown. See src/berbice.ts and npm run berbice.',
    '# ================================================================',
  ];

  for (const [corridor, held] of byCorridor) {
    out.push('');
    out.push(`# ---------------------------------------------------------------- ${corridor}`);
    for (const row of held) out.push(row.line);
  }

  const body = fs.readFileSync(TARIFF, 'utf8').replace(/\s*$/, '');
  fs.writeFileSync(TARIFF, `${body}\n${out.join('\n')}\n`, 'utf8');

  console.log('');
  console.log(`${rows.length} taxi-only row(s) written to data/delivery-zones.csv`);
  console.log('');
  for (const anchor of [
    'Fort Wellington',
    'New Amsterdam',
    'Rose Hall',
    'Corriverton',
    'Moleson Creek',
    'Amelia\'s Ward',
    'Wismar',
    'MacKenzie',
    'Linden',
  ]) {
    const row = rows.find((r) => r.place.toLowerCase() === anchor.toLowerCase());
    if (row) {
      console.log(`  ${anchor.padEnd(18)} ${String(row.km).padStart(6)} km   $${row.fee.toLocaleString()}`);
    }
  }
}

// Only when run on purpose. `fareAt` and `namesFor` are read by the test
// suite, and a module that rewrites the tariff the moment it is imported
// would price Berbice again on every run.
if (process.argv[1] && /berbice\.ts$/.test(process.argv[1])) main();
