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
import { parseZones, loadZones, findZone, type Zone } from './zones.ts';

/** Dollars per kilometre beyond the last priced place. The tariff's own rate. */
const PER_KM = 100;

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
   * The point the $100 line is drawn from: a place already priced, and its
   * distance from the map rather than assumed.
   */
  from: { place: string; km: number; fee: number };
  /**
   * The first kilometre this leg is allowed to price, which is NOT always
   * where the line starts.
   *
   * Linden is priced on the line from Georgetown, but only the places past
   * the end of the priced highway are its business. Without this it reached
   * back down the road and re-priced the East Bank hamlets below Soesdyke,
   * which have a band of their own and nothing to do with Linden.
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
    from: { place: 'Mahaicony', km: 47.2, fee: 5000 },
    beyondKm: 47.2,
    beyondPlace: 'Mahaicony',
    corridor: 'East Coast Demerara',
    bands: [
      { upTo: 80, zone: 'West Coast Berbice near' },
      { upTo: 100, zone: 'West Coast Berbice' },
      { upTo: 125, zone: 'Corentyne near' },
      { upTo: 145, zone: 'Corentyne' },
      { upTo: 999, zone: 'Corentyne far' },
    ],
  },
  {
    key: 'linden',
    villages: './data/highway-to-linden.csv',
    // From GEORGETOWN, on the same $100 a kilometre as everything else,
    // rather than continuing the highway from its own edge.
    //
    // Continuing from Moblissa was the literal answer and gave Linden
    // $6,000 at 90 km, because Moblissa is $5,000 at 80 km and that works
    // out at $56 a kilometre — the highway has always been one flat band
    // rather than priced by distance. It left Linden $3,800 cheaper than
    // New Amsterdam five kilometres nearer, on the other road. Priced from
    // Georgetown the two roads agree with each other.
    //
    // It does leave a step on the highway itself: Moblissa at 80 km is
    // still $5,000 and Linden at 90 km is $9,300. That is the old flat band
    // showing through, and re-pricing it is a separate decision about
    // places the map does not carry as settlements.
    from: { place: 'Georgetown', km: 1.9, fee: 500 },
    // Only past the end of the priced highway. Moblissa is not a place node
    // in the map, so its distance comes from the things that are: the
    // Moblissa health centre at 80.3 km and the Moblissa river at 81.3.
    beyondKm: 80.3,
    beyondPlace: 'Moblissa',
    corridor: 'East Bank Demerara',
    // One town, one price: $100/km from Georgetown at Linden's own 90.2 km.
    // The wards and the few places around them are all within three
    // kilometres of it.
    bands: [{ upTo: 999, zone: 'Linden', flat: 9300 }],
    byHand: ['Wisroc', 'Blueberry Hill'],
  },
];

type Village = { name: string; km: number; priced: boolean };

const BY_HAND = path.resolve('./data/places-by-hand.csv');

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
    out.push({ name, km: kmFromTown(lat, lon), priced: false });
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
    return {
      name: (cells[1] ?? '').trim(),
      km: Number(cells[3] ?? 0),
      priced: (cells[5] ?? '').trim() === 'yes',
    };
  });
}

/** What a car to this village costs, continuing the tariff's own line. */
export function fareAt(km: number, leg: Leg = LEGS[0]!, perKm = PER_KM): number {
  const beyond = Math.max(0, km - leg.from.km);
  const raw = leg.from.fee + beyond * perKm;
  return Math.round(raw / ROUND_TO) * ROUND_TO;
}

function bandFor(km: number, leg: Leg): { zone: string; flat?: number } {
  for (const band of leg.bands) if (km <= band.upTo) return band;
  return leg.bands[leg.bands.length - 1]!;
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

    for (const v of villages) {
      const band = bandFor(v.km, leg);
      const zone = band.zone;
      const fee = band.flat ?? fareAt(v.km, leg);
      for (const name of namesFor(v.name)) {
        if (already.has(name.toLowerCase())) continue;
        const candidate: Zone = {
          place: name,
          zone,
          fee,
          taxiOnly: true,
          corridor: leg.corridor,
        };
        const breaks = wouldChangeAnything(candidate, [...base, ...kept], probes, before);
        if (breaks) {
          spoiled.push(`${name} (${breaks})`);
          continue;
        }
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
    }

    const skipped = villages.filter((v) => namesFor(v.name).length === 0);
    notes.push(
      `${leg.key}: ${added} row(s) from ${villages.length - skipped.length} village(s) ` +
        `beyond ${leg.beyondPlace} (${leg.beyondKm} km), priced at $${PER_KM}/km ` +
        `from ${leg.from.place} ($${leg.from.fee} at ${leg.from.km} km)`,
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
    `# Priced at $${PER_KM} the kilometre beyond the last place each road`,
    '# already priced, continuing that road rather than starting a new line:',
    ...LEGS.map(
      (leg) =>
        `#   ${leg.key}: past ${leg.beyondPlace} (${leg.beyondKm} km), on the line from ` +
        `${leg.from.place} ($${leg.from.fee} at ${leg.from.km} km)`,
    ),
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
