/**
 * What a delivery costs, by the place it goes to.
 *
 * A tariff of named villages rather than a distance formula, because
 * straight-line kilometres lie about exactly the trips that cost most: the
 * west bank is five kilometres from Stabroek across the water and
 * twenty-five by road, and `location.ts` says so in as many words. A zone
 * knows the bridge is there.
 *
 * Read from a CSV so the base can edit its own prices without a deploy, and
 * re-read on every boot. The place name is what gets stored against a
 * customer, never the figure - a price changed in the file must reprice the
 * next order rather than leaving a number nobody charges any more.
 */
import { KIND_WORD } from './kind-words.ts';
import fs from 'node:fs';
import path from 'node:path';
import { config, money } from './config.ts';

export type Zone = {
  /** The name as the base wrote it, which is what gets read back to a customer. */
  place: string;
  /** The band it belongs to, for the receipt and the associate's card. */
  zone: string;
  fee: number;
  /**
   * Priced for a car, but not for a delivery.
   *
   * One table has always priced two different things: the fare on a trip and
   * the charge on a delivery. That held while the tariff reached as far as a
   * delivery associate could sensibly go and come back. Berbice does not:
   * Moleson Creek is a 190 km drive each way, so a car can be sent and a bag
   * of rice cannot.
   *
   * A fourth column on the row, so no existing row changes meaning. Fares
   * read the whole tariff; the delivery charge and the delivery picker skip
   * these.
   */
  taxiOnly: boolean;
  /**
   * THE TRUNK: which road out of Georgetown, for working out a fare.
   *
   * Read from the file's own section headings, and it is not where somebody
   * IS - it is the road their fare is built along. The whole of Berbice says
   * `East Coast Demerara` and the whole of Linden says `East Bank Demerara`,
   * because that is the road each is at the end of, and that is exactly what
   * `sharedTrunk` needs: two places on one trunk cost the difference between
   * them, two on different trunks cost the sum through town. Linden to
   * Diamond is $9,000 differenced and would be $12,600 added.
   *
   * So this is right, and reading it as geography is what was wrong. Use
   * `stretch` for that - the two were one field doing two jobs, and about
   * thirty-five places in the shop were asking this one the other question.
   */
  corridor: string;
  /**
   * THE STRETCH: where somebody actually is, for saying so and for finding
   * who is near them.
   *
   * Taken from the band, which has recorded it all along: New Amsterdam and
   * Canje, West Coast Berbice, Corentyne, Linden. Nothing had to be added to
   * the tariff for this - only read from the right column.
   *
   * What it fixed: `where-is` told a customer in Berbice they were "on the
   * East Coast Demerara", a hundred kilometres from where they stood; the
   * destination picker offered one East Coast Demerara list holding the
   * whole of Berbice; and a staged dispatch offer widened a Linden job to
   * every driver on the East Bank, which means Georgetown.
   */
  stretch: string;
};

export type ZoneMatch = Zone & {
  /** True when the customer's words name the place outright. */
  exact: boolean;
  /** Edit distance between the two sound-alike forms. 0 on an exact match. */
  distance: number;
};

export type ZoneLookup =
  /** One place, and the base is sure of it. Still read it back before quoting. */
  | { kind: 'found'; match: ZoneMatch }
  /**
   * Several places fit, so nothing can be quoted or dispatched until the
   * customer says which. Two villages share the name Golden Grove on
   * different corridors, and the question is about WHICH VILLAGE and not
   * about the fare - see `hasToBeAsked` for the day that distinction cost
   * somebody a car down the wrong road.
   */
  | { kind: 'ambiguous'; candidates: ZoneMatch[] }
  /** Nothing in the tariff is close enough to say out loud. */
  | { kind: 'unknown' };

/* ------------------------------------------------------------- the tariff */

let TARIFF: Zone[] = [];

/** Parses the tariff CSV. Comment lines and blanks are skipped. */
export function parseZones(text: string): Zone[] {
  const out: Zone[] = [];
  const lines = text.split(/\r?\n/);
  // The section headings are the corridors, and they are the only thing in
  // this file that says which places are on the road to one another. Read
  // from the headings rather than inferred from the band names: "Highway" is
  // the East Bank continuing and "Outer" is the East Coast, and no amount of
  // reading those two words tells you so.
  let corridor = '';
  for (const raw of lines) {
    const line = raw.trim();
    const heading = line.match(/^#\s*-{3,}\s*(.+?)\s*$/);
    if (heading) {
      corridor = heading[1]!.replace(/,.*$/, '').trim();
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    const cells = line.split(',').map((c) => c.trim());
    if (cells.length < 3) continue;
    // The header, in whatever case it was written.
    if (cells[0]!.toLowerCase() === 'place') continue;
    const fee = Number(cells[2]!.replace(/[^0-9.]/g, ''));
    if (!cells[0] || !Number.isFinite(fee)) continue;
    // A fourth cell, absent from every row written before this existed, so
    // its absence has to mean "deliver there as always".
    const fourth = (cells[3] ?? '').toLowerCase();
    out.push({
      place: cells[0]!,
      zone: cells[1] || cells[0]!,
      fee,
      taxiOnly: fourth === 'taxi' || fourth === 'taxi_only' || fourth === '1' || fourth === 'yes',
      corridor: corridor || cells[1] || cells[0]!,
      stretch: stretchOfBand(cells[1] || corridor || cells[0]!),
    });
  }
  return out;
}

/**
 * The bands that are not the name of anywhere.
 *
 * Three of them are catch-alls rather than stretches of road, and a customer
 * told "you are in Outer" has learned nothing. Each is mapped to the stretch
 * it is really part of: Mahaicony's `Outer` is the far East Coast, Madewini's
 * `Highway` is the Soesdyke-Linden road, and `Greater Georgetown` is the city.
 */
const BAND_IS_REALLY: Record<string, string> = {
  Outer: 'East Coast',
  Highway: 'Linden Highway',
  'Greater Georgetown': 'Georgetown',
};

/**
 * The stretch a band belongs to: the band with any `near` or `far` taken off.
 *
 * `West Coast Berbice near` and `West Coast Berbice` are one stretch priced
 * in two halves, and somebody standing in either is in West Coast Berbice.
 * The suffix says how far along, which is the band's other job.
 */
export function stretchOfBand(band: string): string {
  const bare = band.replace(/ (near|far)$/i, '').trim();
  return BAND_IS_REALLY[bare] ?? bare;
}

export function loadZones(text: string): number {
  tried = true;
  TARIFF = parseZones(text);
  WHERE_WORDS = null;
  return TARIFF.length;
}

let tried = false;

/**
 * Every place in the tariff, longest name first, which is how matching reads
 * it.
 *
 * Loads the file on first use rather than waiting to be asked. The server
 * loads it at boot anyway; this is so the test suite, the walkthroughs and the
 * card gallery price a delivery the same way the base does, instead of
 * quietly falling back to the flat fee and proving nothing.
 */
export function zones(): Zone[] {
  if (TARIFF.length === 0 && !tried) {
    tried = true;
    loadZonesFromDisk();
  }
  return [...TARIFF].sort((a, b) => b.place.length - a.place.length);
}

export function zoneCount(): number {
  return zones().length;
}

/**
 * The tariff in the order the file lists it, which runs outward from town.
 *
 * `zones()` sorts by name length, because that is the order matching has to
 * read it in. A list put in front of a customer needs the base's own order
 * instead: "Georgetown, Kingston, Cummingsburg" is a road, and the same places
 * sorted by how long their names are is nothing at all.
 */
export function tariff(): Zone[] {
  // Through zones() rather than TARIFF directly, so the file still loads on
  // first use.
  zones();
  return [...TARIFF];
}

/**
 * The stretches of road, in the order the tariff lists them.
 *
 * These are for MENUS and for saying where somebody is, so they are stretches
 * and not trunks. It used to return the five trunks, which put the whole of
 * Berbice - about a hundred and ninety places - behind one heading reading
 * `East Coast Demerara`, paged four at a time. Now it reads East Coast, West
 * Coast Berbice, New Amsterdam and Canje, Corentyne, and a customer can find
 * where they are going.
 */
export function stretches(): string[] {
  const out: string[] = [];
  for (const z of tariff()) if (!out.includes(z.stretch)) out.push(z.stretch);
  return out;
}

/**
 * The trunks, in the order the tariff lists them.
 *
 * Five: the four roads out of town and the town itself. Not for menus and
 * not for telling anybody where they are - for the arithmetic of a fare and
 * for reports that group by the road a price is built along.
 */
export function trunks(): string[] {
  const out: string[] = [];
  for (const z of tariff()) if (!out.includes(z.corridor)) out.push(z.corridor);
  return out;
}

/** Every place whose fare is measured along one trunk. */
export function placesOnTrunk(trunk: string): Zone[] {
  return tariff().filter((z) => z.corridor === trunk);
}

/** Every place on one stretch, in the tariff's own order. */
export function placesOn(stretch: string): Zone[] {
  return tariff().filter((z) => z.stretch === stretch);
}

/**
 * The places a DELIVERY can be sent to, which is not all of them.
 *
 * Berbice is priced for a car only. Moleson Creek is a 190 km drive each
 * way, so a passenger can be carried there and a bag of rice cannot, and a
 * list offering it to somebody with a basket would be the base promising
 * something nobody is going to do.
 */
export function deliverablePlacesOn(stretch: string): Zone[] {
  return placesOn(stretch).filter((z) => !z.taxiOnly);
}

/** The stretches a delivery can be sent along. */
export function deliverableStretches(): string[] {
  return stretches().filter((c) => deliverablePlacesOn(c).length > 0);
}

/**
 * The place named, when it is priced for a car and not for a delivery.
 *
 * Returned as a name rather than a boolean so the message can say which
 * place it is talking about: "we do not deliver to New Amsterdam" is an
 * answer, and "we do not deliver there" is a shrug.
 */
export function carOnlyPlace(text: string): string | null {
  const found = findZone(text);
  if (found.kind !== 'found') return null;
  return found.match.taxiOnly ? found.match.place : null;
}

/**
 * Loads the tariff from disk. Called once at boot; silent when there is no
 * file, because a base that has not written one simply charges its flat fee.
 */
export function loadZonesFromDisk(): number {
  const where = config.store.zonesPath;
  if (!where) return 0;
  const file = path.resolve(where);
  if (!fs.existsSync(file)) {
    console.warn(`[zones] no tariff at ${file} — delivery stays at the flat fee`);
    return 0;
  }
  try {
    const n = loadZones(fs.readFileSync(file, 'utf8'));
    console.log(`[zones] ${n} place(s) priced`);
    return n;
  } catch (err) {
    console.error('[zones] tariff could not be read:', err);
    return 0;
  }
}

/* ------------------------------------------------------------- the matching */

/**
 * Whether several places that fit equally well have to be put to the customer.
 *
 * TWO TESTS, NOT ONE. The fee used to be the whole of it, and that was a
 * coincidence holding a correctness rule up: the tariff priced the two Golden
 * Groves eight hundred dollars apart, so the question got asked. Repricing
 * the tariff off measured road distance put both at $3,600 - the distance
 * book holds ONE coordinate for the pair, which it admits in its own note -
 * and the fee test then answered the East Bank one in silence to somebody who
 * may have meant the East Coast one, twenty kilometres down a different road.
 * The money would have been right and the car in the wrong village, which is
 * the worse of the two: a fare can be corrected afterwards and a journey
 * cannot. The two carry different fares again now, because the East Bank one
 * keeps its hand-written figure rather than a measurement of the wrong
 * village - but the rule must not rest on that happening to be so.
 *
 * So a DIFFERENT CORRIDOR is a question even at the same price. The same
 * corridor at the same price is not: Georgetown's wards are seventeen names
 * for one flat fare on one road, and asking which ward would be asking
 * somebody to choose between answers that do the same thing.
 *
 * This is the rule `findZoneForDelivery` already states in words further up -
 * "two places a bag could reach is still a question even when the two cost
 * the same" - now true of the lookup itself rather than only of its caller.
 */
function hasToBeAsked(candidates: { fee: number; corridor: string }[]): boolean {
  if (candidates.length < 2) return false;
  return (
    new Set(candidates.map((c) => c.fee)).size > 1 ||
    new Set(candidates.map((c) => c.corridor)).size > 1
  );
}


/**
 * Punctuation and case gone, so "Vreed-en-Hoop" and "vreed en hoop" are one.
 *
 * AN AMPERSAND IS THE WORD "AND", not punctuation to be swept away. It used
 * to go the way of every other symbol, which left `Cove & John` as `cove
 * john` — and the tariff carries Cove and John at $3,000, so the shop could
 * not find it and answered John on the Corentyne at $12,600 instead.
 *
 * It runs BOTH WAYS, because the tariff writes one of its own names with an
 * ampersand: Stevedor & Postal Scheme. Somebody who typed that out in full
 * reached nothing at all. Six names carry an & or the word and, and every one
 * of them failed in one direction or the other:
 *
 *     Stevedor & Postal Scheme            typed "and"  -> nothing
 *     Cove and John                       typed "&"    -> John, $9,600 over
 *     Free and Easy                       typed "&"    -> nothing
 *     Rising Sun New Amsterdam and Canje  typed "&"    -> New Amsterdam
 *     Eliza and Mary                      typed "&"    -> nothing
 *     Number 78 Eliza and Mary            typed "&"    -> nothing
 *
 * THE OBVIOUS FIX WAS WORSE AND WAS MEASURED. Dropping the word "and" as
 * well, so both spellings met in the middle, fixed all six and cost 84 more
 * wrong answers across the 117,033 single-keystroke slips on the tariff —
 * 95.3% correct down to 95.0%. The matcher's slack is counted per word and
 * against each word's length, so taking a word out of a name leaves less to
 * tell it from its neighbours. This is the same measurement that rejected the
 * first-letter rule, and it rejected this too.
 *
 * So the ampersand becomes the word and the word stays. WHAT THAT COSTS is
 * one slip of one name. The line below is a no-op on any string without an &,
 * and Stevedor & Postal Scheme is the only tariff name that has one, so its
 * own 547 slips are the only answers that can move: 546 correct became 545,
 * nothing answered the wrong place either way, and the slip that moved is
 * `stevedor postal scheme` — the ampersand deleted altogether, which is the
 * case this deliberately does NOT fix. The full sweep was run and returned
 * 111,494 / 256 / 5,283 against 111,495 / 256 / 5,282, exactly as that
 * reasoning says it must.
 *
 * Leaving the joining word out entirely is therefore still broken on purpose:
 * `Cove John` answers John and `Eliza Mary` reaches nothing. Catching those
 * is what cost the 84.
 */
export function plain(s: string): string {
  return s
    .replace(/&/g, ' and ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * How a name sounds, roughly, so a spelling nobody agrees on still matches.
 *
 * Guyanese place names are Dutch, French and English in one breath and are
 * written a dozen ways: Klien and Klein Pouderoyen, Pouderoyan, Vreed-en-Hoop
 * and Freed en Hoop, Mon Repos and Mon Repose, Beterverwagting with any number
 * of letters. Spelling is not what a customer is being asked about.
 *
 * Deliberately crude: doubled letters collapse, the digraphs that vary most
 * are flattened, and voiced and unvoiced pairs that swap in Dutch spelling are
 * treated as one. It is only ever used to RANK candidates - the name is then
 * read back to the customer for a yes, so a wrong guess costs a question
 * rather than a price.
 */
export function soundalike(s: string): string {
  let t = plain(s);
  t = t
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/th/g, 't')
    .replace(/gh/g, 'g')
    .replace(/sch/g, 'sk')
    // Dutch -cht is the -gt the same village is spelled with elsewhere:
    // Uitvlucht and Uitvlugt are one place. Before c becomes k below, or the
    // two spellings end up two letters apart.
    .replace(/cht/g, 'gt')
    // ij, ei and y all land on the same sound in these names.
    .replace(/ij/g, 'i')
    .replace(/ei/g, 'i')
    .replace(/y/g, 'i')
    // oe and ou are u; oo is long but spelled both ways. So is ow, and it has
    // to be flattened HERE rather than left to the w rule below — Powderoyen
    // and Pouderoyen are the same village, and "pof" against "pu" is two
    // letters apart for no reason anybody said out loud.
    .replace(/oe/g, 'u')
    .replace(/ou/g, 'u')
    .replace(/ow/g, 'u')
    .replace(/oo/g, 'u')
    // v, w and f swap constantly between Dutch and English spellings.
    .replace(/w/g, 'v')
    .replace(/v/g, 'f')
    .replace(/z/g, 's')
    .replace(/c/g, 'k')
    // A trailing e is silent in most of these.
    .replace(/e\b/g, '')
    // And then any letter doubled is one letter.
    .replace(/(.)\1+/g, '$1');
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Edit distance where swapping two neighbouring letters costs one, not two.
 *
 * Plain edit distance charges a transposition twice — once to take the letter
 * out and once to put it back — which is wrong about thumbs. Typing "Leonroa"
 * for Leonora is one slip, and counting it as two put it in the same bracket
 * as Mahdia against Mahaica, which is two deliberate differences between two
 * real towns several hundred kilometres apart. The slack then had to be set
 * loose enough for the typo, which left it loose enough for the town.
 *
 * Counting the swap as the single slip it is separates them, so the allowance
 * can be tight and still forgive the commonest mistake anybody makes.
 *
 * Capped, so a long mismatch costs nothing to reject.
 */
export function distance(a: string, b: string, cap = 4): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > cap) return cap + 1;

  // Three rows rather than two: a transposition needs the row before last.
  let twoBack: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j]! + 1,
        row[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      // The two letters either side swapped over.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j]!, twoBack[j - 2]! + 1);
      }
    }
    twoBack = prev;
    prev = row;
    if (Math.min(...row) > cap) return cap + 1;
  }
  return prev[b.length]!;
}

/** Whole words only, so Diamond is not found inside Diamondback Street. */
function holds(whole: string, part: string): boolean {
  if (!whole || !part) return false;
  return ` ${whole} `.includes(` ${part} `);
}

/**
 * Words an address carries that never name a village on their own.
 *
 * This is not a list of things to ignore. It is the list of words whose
 * presence proves NOTHING about where somebody is - a door number, the kind
 * of road, which coast, a landmark. Everything NOT in here is a word that
 * might be the name of the place, and that is the whole use of it: see
 * `namesSomething` below.
 */
const FILLER = new Set([
  // the door
  'lot', 'plot', 'no', 'num', 'number', 'apt', 'flat', 'house', 'home',
  'building', 'upstairs', 'downstairs',
  // the kind of road
  'street', 'st', 'road', 'rd', 'avenue', 'ave', 'drive', 'lane', 'alley',
  'crescent', 'circle', 'way', 'path', 'highway', 'embankment', 'dam',
  'backdam', 'boulevard', 'close', 'court', 'terrace', 'railway', 'line',
  'sideline', 'scheme', 'housing', 'block', 'phase', 'garden', 'gardens',
  'area', 'section', 'settlement', 'squatting', 'pasture', 'field',
  // which way
  'east', 'west', 'north', 'south', 'upper', 'lower', 'middle', 'coast',
  'bank', 'front', 'back', 'side', 'demerara', 'berbice', 'essequibo',
  'corentyne', 'canje', 'guyana', 'region',
  // what kind of place
  'village', 'town', 'ward', 'new', 'old', 'main', 'public',
  // the landmark they are standing by
  'market', 'mall', 'hospital', 'school', 'church', 'mosque', 'temple',
  'park', 'square', 'junction', 'corner', 'gate', 'bridge', 'stelling',
  'wharf', 'station', 'depot', 'compound', 'yard', 'shop', 'store',
  'seawall', 'near', 'behind', 'opposite', 'next', 'beside',
  // and the sentence around it, because an address arrives inside one -
  // "im at beterverwagtin now", "need a car from vergenoegen today". A word
  // here can never cause a wrong match; leaving one out can only cause a
  // question the shop did not need to ask.
  'going', 'there', 'here', 'please', 'thanks', 'address', 'pickup', 'drop',
  'from', 'into', 'with', 'just', 'then', 'past', 'after', 'before', 'where',
  'about', 'today', 'tonight', 'tomorrow', 'soon', 'need', 'want', 'taxi',
  'ride', 'trip', 'order', 'send', 'deliver', 'delivery', 'waiting',
  // The words a BOOKING is made of, every one of them read elsewhere as
  // meaning something: `which-end.ts` finds the end a sentence names from
  // `going`, `take`, `collect` and `pick`, and a change of mind from
  // `instead` and `rather`. Leaving them out cost a live case - "i want to
  // go to campellville instead", the village one letter short, was refused
  // because `instead` looked like it might be the name of somewhere.
  'instead', 'rather', 'actually', 'change', 'wait', 'make', 'take', 'carry',
  'bring', 'heading', 'headed', 'destination', 'picking', 'pick', 'collect',
  'meet', 'come', 'hello', 'okay', 'thank',
]);

/**
 * Whether a word left over from a match might itself be naming the place.
 *
 * Four letters, because under that is `ecd`, `st`, a house number - too
 * little to be anywhere. And not in FILLER, because `east` is as long as
 * `hope` and says nothing.
 */
function namesSomething(word: string): boolean {
  return word.length >= 4 && !FILLER.has(word);
}

/**
 * How much slack a name of this length gets: one letter per seven, at least
 * one and never more than three.
 *
 * Proportional, because the thing that matters is not how many letters are
 * wrong but what share of the name they are. Two wrong letters in
 * Beterverwagting is a thumb on a phone; two in Mahaica is a different place.
 *
 * It used to be banded — one letter up to five, two up to nine, three beyond —
 * which gave a seven-letter name two letters of slack, nearly a third of it.
 * That is how *Mahdia*, a mining town several hundred kilometres inland, was
 * silently read as *Mahaica* on the coast and quoted $4,800. Measured against
 * a typo of every place in the tariff, every wrong answer the matcher gave sat
 * in that second letter of slack; at one letter it gave none at all.
 *
 * The cost is that a name mistyped twice now goes unmatched instead of being
 * guessed at, and the agent asks. For a fare that is the right way round: a
 * question costs a message, a wrong village costs the difference between $700
 * and $4,800 and nobody notices until the car arrives.
 */
/**
 * A letter of slack per this many letters of the name.
 *
 * Named because `allowance` and `slackEarned` below both have to count in the
 * same units, and two sevens that must agree is two sevens that can drift.
 */
const LETTERS_PER_SLIP = 7;

/**
 * The slack the name EARNED BY ITS OWN LENGTH, without the floor of one a word
 * that `allowance` adds on top.
 *
 * `allowance` gives every word at least one letter, because without it a
 * four-letter village could never be misspelled at all and `Hope` would have
 * to be typed perfectly. That floor is a CHARITY, not a measurement: `Tain` is
 * four letters and earns nothing, so the letter it is forgiven is a quarter of
 * the whole name.
 *
 * Charity is enough to price a village nobody else is claiming. It is not
 * enough to outrank a street the shop has written down — which is the one
 * place this is read, in `aStreetTheTariffMisread`.
 */
export function slackEarned(name: string): number {
  const perWord = name
    .split(' ')
    .reduce((sum, word) => sum + Math.floor(word.length / LETTERS_PER_SLIP), 0);
  return Math.min(3, perWord);
}

export function allowance(name: string): number {
  // A letter of slack per seven, counted WORD BY WORD and never less than one
  // a word, up to three for the whole name.
  //
  // The floor is what `slackEarned` above leaves out, and the difference
  // between them is what tells a misspelling from a charity.
  //
  // Per word rather than over the whole string, because a budget spent on one
  // word is a different word. "Meadow Bank" is eleven characters and used to
  // get three letters of slack, which let it answer to "Diamond, East Bank" —
  // every one of those three spent turning "east" into "meadow", with "bank"
  // doing all the work. Per word it gets one and one, and the match fails as
  // it should.
  //
  // Proportional rather than banded, because what matters is not how many
  // letters are wrong but what share of the word they are. Two wrong letters
  // in Beterverwagting is a thumb on a phone. Two in Mahaica is *Mahdia*, a
  // mining town several hundred kilometres inland, silently quoted $4,800 as
  // though it were on the coast.
  //
  // One letter is enough to forgive the commonest mistakes because the
  // distance below counts a swapped pair as one, and because soundalike has
  // already flattened the spellings people genuinely disagree about.
  const perWord = name
    .split(' ')
    .reduce(
      (sum, word) => sum + Math.max(1, Math.floor(word.length / LETTERS_PER_SLIP)),
      0,
    );
  return Math.min(3, perWord);
}

/**
 * Finds the place in an address.
 *
 * Three passes, strongest first. A name written outright wins; the longest
 * such name wins over a shorter one inside it, so Golden Grove is not priced
 * as Grove and Good Hope is not priced as Hope. Only then are near-spellings
 * considered, and only against windows of the same word count, so a long
 * address cannot drift into a short village name.
 */
/**
 * The tariff's own spelling of a place somebody typed.
 *
 * The near-matcher has always been able to price a misspelling — `Bagotvile`
 * is priced as Bagotville and always was — but what got written down, read
 * back and put in front of the passenger was the typing. So a passenger was
 * asked to agree to `Bagotvile`: a place that does not exist, at a price
 * they cannot check against anything, with no way to tell whether the base
 * had understood them or guessed.
 *
 * Only a SPELLING match is rewritten, which is what `exact: false` means
 * here. The other way a lookup succeeds is by containing the place —
 * `14 Delph Street, Campbellville` finds Campbellville — and rewriting that
 * one would throw away the street and leave a driver with a village to
 * search. So:
 *
 *   Bagotvile                       -> Bagotville   (corrected)
 *   14 Delph Street, Campbellville  -> unchanged
 *   Diamond                         -> unchanged
 *   somewhere nobody has heard of   -> unchanged
 */
export function asTariffPlace(text: string): { place: string; corrected: boolean } {
  const said = String(text ?? '').trim();
  const found = findZone(said);
  if (found.kind !== 'found' || found.match.exact !== false) {
    return { place: said, corrected: false };
  }
  return { place: found.match.place, corrected: found.match.place !== said };
}

/**
 * What a place is called by the people who go there.
 *
 * Not nicknames and not slang: these are the ordinary names. Nobody asks for
 * a car to Beterverwagting, they ask for BV, and the tariff had never heard
 * of it — the lookup came back `unknown` and the passenger was asked again
 * for a place they had already named correctly. The gazetteer these names
 * were geocoded against does not list them either, because it lists what is
 * on a map rather than what is in a mouth.
 *
 * Keyed and valued in the plain form, and substituted WORD BY WORD, so "BV
 * public road" and "GT" both land. Added only on the word of somebody who
 * lives there — a wrong alias is a car sent to the wrong village, and
 * nothing downstream would question it.
 */
const ALIASES: Record<string, string> = {
  bv: 'beterverwagting',
  gt: 'georgetown',
};

const expandAliases = (said: string): string =>
  said
    .split(' ')
    .map((word) => ALIASES[word] ?? word)
    .join(' ');

/**
 * The tariff's answer to what somebody typed.
 *
 * A short form is swapped for the name before anything else happens, and
 * what comes back is marked as not being what they wrote — which is true,
 * and is what has the trip written down as Beterverwagting rather than as
 * BV. See asTariffPlace, which is where that matters.
 */
export function findZone(text: string): ZoneLookup {
  return atMostFour(lookedUp(text));
}

/**
 * The tariff's answer for a place a BAG is going to, which is not the
 * question a car asks.
 *
 * A name a car has to ask about is often perfectly settled for a delivery.
 * "Queenstown" is two places — Queenstown Georgetown at $500 and Queenstown
 * Corentyne, a taxi fare of $17,400 — so a car is owed the question and a
 * bag is not: only one of the two can take a delivery. Of the 37 names this
 * tariff calls ambiguous, 21 have exactly one meaning a delivery could use.
 *
 * HERE RATHER THAN IN THE CALLER, and that is the whole reason this function
 * exists. `findZone` cuts its candidates to four, because four is what fits
 * on a screen as buttons — so a caller that narrowed the four itself would
 * be deciding MONEY from a list that had already been cut for a screen, and
 * would answer confidently with the one deliverable place it could still
 * see. Narrowing belongs where the whole list is.
 */
export function findZoneForDelivery(text: string): ZoneLookup {
  const found = lookedUp(text);
  if (found.kind !== 'ambiguous') return atMostFour(found);

  const canCarry = found.candidates.filter((c) => !c.taxiOnly);
  // EXACTLY ONE, never the cheapest of several: the name goes on the card
  // and an associate drives to it, so two places a bag could reach is still
  // a question even when the two cost the same.
  //
  // AND ONLY WHEN THE ONE LEFT IS REALLY WHAT THEY SAID. Dropping the taxi
  // fares out of a question answers it, and some of those questions were
  // worth asking: a bare "Adventure" is Bachelor's Adventure and Adventure
  // Corentyne, and taking the Corentyne away left the base saying Bachelor's
  // Adventure on its own authority. Bachelor's Adventure is not Adventure.
  // So the survivor has to be the words with nothing on it but where it is.
  const said = plain(expandAliases(plain(text)));
  const only =
    canCarry.length === 1 && onlyQualifiedByWhere(said, canCarry[0]!.place) ? canCarry[0] : null;
  if (only) return { kind: 'found', match: { ...only, exact: false, distance: 0 } };
  if (canCarry.length === 0) return { kind: 'unknown' };
  return atMostFour({ kind: 'ambiguous', candidates: canCarry });
}

/**
 * Four, because four buttons fit on a telephone.
 *
 * The matcher used to cut the list at each of the places it builds one,
 * which put a screen's limit inside the tariff — and then `priceDelivery`
 * came to ask which of the places a bag could reach, and got an answer off
 * a list that had been shortened before it arrived. The cut is one thing
 * and belongs in one place: here, on the way out, after everything that
 * decides anything has seen the whole list.
 */
function atMostFour(found: ZoneLookup): ZoneLookup {
  return found.kind === 'ambiguous'
    ? { kind: 'ambiguous', candidates: found.candidates.slice(0, 4) }
    : found;
}

function lookedUp(text: string): ZoneLookup {
  const said = plain(text);

  // The short form ON ITS OWN is the place, and is not what the place is
  // called, so the trip gets written down under the name. `B.V.` arrives
  // here as `b v`, which is why the spaces come out before the lookup.
  const alone = ALIASES[said.replace(/\s+/g, '')];
  if (alone) {
    const found = lookupZone(alone);
    return found.kind === 'found'
      ? { kind: 'found', match: { ...found.match, exact: false } }
      : found;
  }

  // Inside a longer address it is a word like any other: swapped so the
  // matcher can read the rest, and the address kept exactly as written.
  // `Lot 8 BV` is where a driver is going; `Beterverwagting` is only how
  // the trip is priced, and overwriting one with the other loses the lot
  // number.
  return lookupZone(expandAliases(said));
}

/**
 * A last try with the spaces taken out, both sides.
 *
 * The matcher works on whole words, so a name somebody splits in two is a
 * pair of words that are not villages: **El Dorado** found nothing while
 * Eldarado — the same name misspelled — was matched by sound without
 * trouble. Reported by a customer, and the same fault as "george town" for
 * Georgetown, which was noticed when Berbice was priced and left alone as a
 * gap in the quote. It is not a gap in the quote. It is a gap here.
 *
 * Only ever reached when the answer would otherwise be "unknown", so it can
 * turn nothing into something and can never change an answer the tariff
 * already gives. That is the whole safety of it: no existing match, and no
 * existing ambiguity, moves.
 *
 * Exact first, then by sound, and NO near-match slack. Collapsing the
 * spaces already throws away the one thing that keeps short names apart,
 * and a letter of slack on top of that would start matching halves of other
 * names.
 */
function asOneWord(said: string): ZoneLookup {
  // The house number goes first, as it does everywhere else in the shop:
  // "Lot 5 El Dorado" is an address, and squeezing it whole would look for
  // a village called lot5eldorado.
  const door = /^(?:lot|plot|no[.]?|number|#)?[ ]*[0-9]+[a-z]?[ ,-]+/i;
  const words = said.replace(door, '').trim();

  const squeeze = (text: string): string => plain(text).replace(/ /g, '');
  // Either side may be the one carrying the space. "El Dorado" is the
  // customer splitting Eldorado; "Nonpariel" is the map joining up Non
  // Pareil, which the tariff has had all along — and requiring a space in
  // what was TYPED missed every one of those, so the village looked
  // missing and was about to be priced a second time under its other
  // spelling.
  const asked = squeeze(words);
  if (asked.length < 5) return { kind: 'unknown' };

  const exact: Zone[] = [];
  const sounded: Zone[] = [];
  for (const z of zones()) {
    const theirs = squeeze(z.place);
    if (theirs.length < 5) continue;
    if (theirs === asked) exact.push(z);
    else if (soundalike(theirs) === soundalike(asked)) sounded.push(z);
  }

  // And one letter of slack, but only on a long name and only when exactly
  // one place fits.
  //
  // "Nonpariel" is how the map spells Non Pareil, which the tariff has had
  // all along: squeezed they are nonpariel and nonpareil, one swap apart,
  // and without this the village looked missing and was about to be priced
  // a second time under its other spelling. Long names only, because a
  // letter of slack on a short one is a different place, and a single
  // candidate only, because this is already the second guess.
  const nearly: Zone[] = [];
  if (exact.length === 0 && sounded.length === 0 && asked.length >= 8) {
    for (const z of zones()) {
      const theirs = squeeze(z.place);
      if (theirs.length < 8) continue;
      if (distance(soundalike(theirs), soundalike(asked), 2) <= 1) nearly.push(z);
    }
  }

  const hits = exact.length > 0 ? exact : sounded.length > 0 ? sounded : nearly;
  if (hits.length === 0) return { kind: 'unknown' };
  if (hits === nearly && hits.length > 1) return { kind: 'unknown' };
  if (hasToBeAsked(hits)) {
    return {
      kind: 'ambiguous',
      candidates: hits.map((z) => ({ ...z, exact: false, distance: 0 })),
    };
  }
  return { kind: 'found', match: { ...hits[0]!, exact: false, distance: 0 } };
}

/**
 * The kinds of road a street name ends in.
 *
 * Narrower than FILLER on purpose: these are the words that say the thing in
 * front of them is the name of a ROAD, and nothing else in FILLER does that.
 */
const ROAD_TYPES = new Set([
  'street', 'st', 'road', 'rd', 'avenue', 'ave', 'drive', 'lane', 'alley',
  'crescent', 'circle', 'way', 'path', 'highway', 'embankment',
  'boulevard', 'close', 'court', 'terrace',
  // NOT `dam` and NOT `walk`. In Guyana both are part of a name far more
  // often than they are the kind of road: Yarrow Dam and Plantain Walk are
  // places somebody lives, and "New Amster dam" typed with a stray space is
  // New Amsterdam. Taking the word in front of those left `new`, which is
  // four villages and a question.
]);

/**
 * Takes the street's own name out of an address before looking for a village.
 *
 * "Main Street" was priced as TAIN - a Corentyne village a hundred and fifty
 * kilometres away, at $12,500 - because `main` is one letter from `tain` and
 * `street` is a word that proves nothing on its own. "High Street" came back
 * as Nigg. "Hope Street" came back as Hope, which is worse for being exactly
 * right about a word and completely wrong about a place.
 *
 * The rule is the one a reader uses without thinking: the word before Street
 * is the name OF the street. So it is removed along with it, and whatever is
 * left is what might be a village - which is why "Lot 20 Garnet Street,
 * Kitty" still finds Kitty, and "Grove Public Road" still finds Grove.
 *
 * A street the tariff cannot place is not a failure here. Streets are looked
 * up in what the shop has actually driven to, which is a different book.
 */
function withoutTheStreetName(said: string): string {
  const words = said.split(' ');
  const keep: boolean[] = words.map(() => true);
  for (let i = 0; i < words.length; i++) {
    if (!ROAD_TYPES.has(words[i]!)) continue;

    // The name in front of it, decided BEFORE the road word is given up:
    // marking the road word first and then changing our mind about the name
    // left "Lot 12 Laing" behind, which is nowhere.
    const before = i - 1;
    const named = before >= 0 && keep[before] && !/^[0-9]/.test(words[before]!);

    // Unless the two of them ARE a place. Laing Avenue is a ward of
    // Georgetown, so "Lot 12 Laing Avenue" has to keep the pair - and the
    // whole-name check cannot see it, because of the door number in front.
    if (named && zones().some((z) => plain(z.place) === `${words[before]} ${words[i]}`)) continue;

    keep[i] = false;
    if (named) keep[before] = false;
  }

  // Nothing left means the address was ONLY a street name, and there is no
  // village hidden in it. Saying so is the whole point: "Main Street" is a
  // street the shop may well have driven to, and it is not Tain.
  return words.filter((_w, i) => keep[i]).join(' ').trim();
}

function lookupZone(raw: string): ZoneLookup {
  const table = zones();
  if (table.length === 0) return { kind: 'unknown' };

  if (!raw) return { kind: 'unknown' };
  // The street's own name goes first, and every branch below reads what is
  // left - not only the near-spelling one. "Hope Street" matched Hope on an
  // EXACT word, which no amount of care about spelling would have caught.
  // A name that IS a place, before anything is taken off it.
  //
  // Some places are named after the road they are on - Laing Avenue,
  // Plantain Walk - and taking the road word off those leaves nothing at
  // all. Asked first, they answer as themselves; asked after, they vanish.
  const whole = table.find((z) => plain(z.place) === raw);
  if (whole) return { kind: 'found', match: { ...whole, exact: true, distance: 0 } };

  const said = withoutTheStreetName(raw);
  if (!said) return { kind: 'unknown' };
  const saidWords = said.split(' ');

  /* What they said IS a place, exactly. First, before anything else.
     
     Without this, "Diamond" was answered with Little Diamond - which is a
     real village containing the whole of what the customer said, so the
     next rule claimed it, and the base read back the wrong name. The price
     happened to be the same, which is worse: nothing would have caught it. */
  const named = table.find((z) => plain(z.place) === said);
  if (named) return { kind: 'found', match: { ...named, exact: true, distance: 0 } };

  /* What they said is PART of a longer name - "Golden Grove" against "Golden
     Grove East Bank". That is a question rather than an answer when the
     candidates sit on different roads out of town, whatever they cost. This
     branch used to ask only when the prices disagreed, and the two Golden
     Groves were eight hundred dollars apart, so it asked. They are not any
     more. */
  const wider = table.filter((z) => holds(plain(z.place), said));
  if (wider.length > 0) {
    if (!hasToBeAsked(wider)) {
      // The shortest, being the nearest to what they actually said.
      const nearest = [...wider].sort((a, b) => a.place.length - b.place.length)[0]!;
      return { kind: 'found', match: { ...nearest, exact: true, distance: 0 } };
    }
    return {
      kind: 'ambiguous',
      candidates: wider.map((z) => ({ ...z, exact: false, distance: 0 })),
    };
  }

  /* Everything the address could be naming, gathered before anything is
     ranked.
     
     Collecting first and judging afterwards is the whole point. Taking the
     first good answer in pass order is what made "Metin Meer Zorg" cost
     $2,600: Meer Zorg is spelled perfectly inside it and Meten-Meer-Zorg is
     one letter out, so an exact match on the shorter name beat a near match
     on the longer one - and quoted a village $1,400 cheaper with complete
     confidence. */
  const found = new Map<string, ZoneMatch & { words: number }>();
  const keep = (z: Zone, exact: boolean, d: number, words: number): void => {
    const had = found.get(z.place);
    if (had && (had.distance < d || (had.distance === d && had.exact))) return;
    found.set(z.place, { ...z, exact, distance: d, words });
  };

  const squashedSaid = soundalike(said).replace(/ /g, '');

  for (const z of table) {
    const written = plain(z.place);
    const target = soundalike(z.place);
    const words = target.split(' ').length;

    // The name as written, whole words only, so Diamond is not found inside
    // Diamondback Street.
    if (holds(said, written)) {
      keep(z, true, 0, words);
      continue;
    }

    // Written as one word - Vreedenhoop, Monrepos, Metenmeerzorg. Only for
    // names that have a space in them: matching a one-word name inside a run
    // of letters is how Diamondback Street gets priced as Diamond.
    if (written.includes(' ') && squashedSaid.includes(target.replace(/ /g, ''))) {
      keep(z, false, 0, words);
      continue;
    }

    // A near spelling, compared on sound rather than letters, against every
    // window of the address with the same number of words as the name.
    const slack = allowance(target);
    let best = slack + 1;
    let at = 0;
    for (let i = 0; i + words <= saidWords.length; i++) {
      const window = soundalike(saidWords.slice(i, i + words).join(' '));
      if (Math.abs(window.length - target.length) > slack) continue;
      const d = distance(window, target, slack);
      if (d < best) {
        best = d;
        at = i;
      }
    }
    if (best <= slack) {
      // A near spelling has to account for the ADDRESS, not just a word of it.
      //
      // Reported from the tariff for Region 10, where this answered six
      // Linden names with villages ninety kilometres away and quoted the
      // fare without asking. `soundalike` folds c into k and v and w into f,
      // so `city` and `kitty` come out identically - and because one word of
      // a longer address was enough on its own, *Canvas City* and *Rainbow
      // City* were both booked to Kitty in Georgetown. By the same road
      // `ward` is one letter from `farm`, so *Amelia Ward* went to Farm on
      // the East Bank while *Amelia's Ward* - the apostrophe the only
      // difference between them - was priced correctly in Linden.
      //
      // Matching one word of an address is right and has to stay: `Lot 8 BV`
      // and `beterverwagtin east coast` are a door number, a village and a
      // coast, and only the village is the place. What was missing is the
      // other half of that - if what is LEFT OVER could itself be the name
      // of somewhere, then the address is naming a place this tariff does
      // not have, and the honest answer is to ask rather than to pick
      // whichever word happened to rhyme.
      const rest = [...saidWords.slice(0, at), ...saidWords.slice(at + words)];

      // AND THE OTHER HALF OF IT: a word INSIDE the window that names a kind
      // of thing rather than a place.
      //
      // The guard above reads what is LEFT OVER. This reads what was
      // CONSUMED, and the pair of them is the whole rule.
      //
      // Reported from the live base as a question about a bank. "Republic
      // Bank" was answered *Republic Park* - a real priced Georgetown
      // village - and settled silently, with a fare on it and a car going to
      // it. `republicbank` against `republicpark` is two letters in twelve
      // and the allowance is about one in seven, so it was comfortably
      // inside. Nothing was left over to catch it: the window WAS the whole
      // message, and `bank` is the very word that got folded into `park`.
      //
      // A village's name does not need `bank`, `market`, `school` or `post
      // office` in it to be recognised, so a near match that had to swallow
      // one of those words to reach the village is not a near match - it is a
      // different thing with a similar sound. Unless the village itself holds
      // that word, which sixteen of the 440 do: New Amsterdam, Meadow Bank,
      // Eccles New Scheme, Hermitage East Bank and the rest. Those compare
      // against their own words and are untouched.
      //
      // MEASURED BOTH WAYS before it was written, because the obvious version
      // of this rule is ruinous. Testing the kind-word anywhere in the
      // MESSAGE rather than inside the window costs 1,281 right answers to
      // rescue 13 - one letter wrong in a village plus the word `market`
      // sitting beside it and the match dies, so "Alexandel Village market"
      // reaches nothing. Over 8,800 typed addresses - all 440 places,
      // correctly spelled and with one letter changed, across ten address
      // shapes - the window version moves every count the right way and not
      // one the wrong way:
      //
      //          |                            | before | after |
      //          | places found by their name |    440 |   440 |
      //          | addresses answered right    |  6,772 | 6,781 |
      //          | addresses answered WRONG    |    142 |   133 |
      //          | addresses answered nothing  |  1,886 | 1,882 |
      //          | landmarks the book disputes |    232 |   229 |
      //
      // The nothings FALL, which looks wrong for a rule that refuses things:
      // declining a bad candidate lets a correct one win the sort instead.
      const swallowed = saidWords
        .slice(at, at + words)
        .some((w) => KIND_WORD.has(w) && !written.split(' ').includes(w));
      if (best > 0 && swallowed) continue;

      if (!rest.some(namesSomething)) keep(z, false, best, words);
    }
  }

  const all = [...found.values()];
  if (all.length === 0) {
    const squeezed = asOneWord(said);
    return squeezed.kind === 'unknown' ? namedInside(said) : squeezed;
  }

  // The most specific name wins before the closest spelling does. A name that
  // accounts for more of what the customer wrote beats one that accounts for
  // less, however well spelled; only then does spelling break the tie, and
  // then the longer name.
  all.sort(
    (a, b) =>
      b.words - a.words ||
      a.distance - b.distance ||
      Number(b.exact) - Number(a.exact) ||
      b.place.length - a.place.length,
  );

  // AN EXACT NAME INSIDE THE ADDRESS BEATS A NEAR SPELLING OF ANOTHER ONE.
  //
  // MEASURED over the 60 short forms the tariff qualifies - the way people
  // actually say a place, `Java` for `Java West Coast` - with a door number
  // in front of each: 14 went to a DIFFERENT VILLAGE. `hope west coast` to
  // Hope EAST Coast, $2,800 against $7,100. `bush lot west` to Bush Lot
  // Farm, $13,600 against $8,300. `java` to Jappa, another county, $14,700
  // where the bare word is a question. Every one settled silently, with a
  // car on the way and a fare on the screen.
  //
  // The cause is not the ranking, which already prefers the name that reads
  // more of the address. It is that a qualified name can only be GATHERED
  // from a window as long as itself: `Belle Vue West Coast Berbice` is five
  // words and `12 belle vue west` is four, so the only candidate ever
  // collected was the two-word `Belle Vue` - a different village.
  //
  // `namedInside` has read short forms correctly since they were first
  // repaired, and ran only where nothing at all was found. A near spelling
  // of some other village was enough to keep it from ever being asked.
  //
  // IT OVERRULES ON TWO GROUNDS AND NO OTHERS: it read MORE of the address
  // than the gathering did, or it read the same amount without bending a
  // spelling to do it. Where the gathering holds an exact name of the same
  // length the gathering stands - there is a village called Belladrum and
  // another called Belladrum Canje, and `12 ... belladrum` means the first,
  // which is what the bare word answers too.
  const best = all[0]!;
  const inside = namedInsideSpan(said);
  if (
    inside.answer.kind !== 'unknown' &&
    (inside.span > best.words || (inside.span === best.words && best.distance > 0))
  ) {
    return inside.answer;
  }

  const top = all[0]!;
  const tied = all.filter(
    (c) => c.words === top.words && c.distance === top.distance && c.exact === top.exact,
  );
  if (hasToBeAsked(tied)) {
    return { kind: 'ambiguous', candidates: tied };
  }
  return { kind: 'found', match: top };
}

/**
 * The words the tariff uses to say WHERE a village is, read off the tariff.
 *
 * Every word of every band and every corridor. `Queenstown Georgetown` is a
 * village plus the band it is in; `Canal Number One` is a village whose name
 * happens to be three words long. Nothing but the tariff itself can tell
 * those apart, and this is the tariff telling.
 */
let WHERE_WORDS: Set<string> | null = null;

function whereWords(): Set<string> {
  if (WHERE_WORDS) return WHERE_WORDS;
  const set = new Set<string>(['east', 'west', 'north', 'south']);
  for (const z of zones()) {
    for (const w of plain(z.zone).split(' ')) if (w) set.add(w);
    for (const w of plain(z.corridor).split(' ')) if (w) set.add(w);
  }
  WHERE_WORDS = set;
  return set;
}

/**
 * Is this tariff name the words somebody wrote with nothing on it but the
 * tariff's own way of saying WHERE?
 *
 * The question the whole of the rest of this reads, and it took three
 * measurements to get right.
 *
 * `Queenstown Georgetown` is a village the tariff qualified by the band it
 * stands in, and nobody writes the band. `Canal Number One` is a village
 * whose name is three words. `Two Friends` and `Bachelor's Adventure` are
 * villages that merely END with a word somebody wrote. Reading only that
 * the words appear SOMEWHERE in the tariff name answered "Canal 2" with
 * Canal Number One; reading only that the leftover words say where
 * answered "Friends" with Two Friends and "Hope" with New Hope.
 *
 * A PREFIX, then, and the rest geography — because the tariff appends where
 * a place is and never prefixes it. Everything it appends is read off the
 * tariff's own band and corridor columns, so a tariff that is repriced
 * repriced this with it.
 */
function onlyQualifiedByWhere(said: string, place: string): boolean {
  const own = plain(place).split(' ');
  const where = whereWords();
  for (let span = own.length; span >= 1; span -= 1) {
    if (!own.slice(span).every((w) => where.has(w))) continue;
    if (holds(said, own.slice(0, span).join(' '))) return true;
  }
  return false;
}

/**
 * A tariff name that is only PART of what the tariff calls the place, named
 * INSIDE a longer address.
 *
 * `lookupZone` already knows a name can be the short form of a longer one -
 * "Golden Grove" against "Golden Grove East Bank" - but it only reads that
 * when the short form is the WHOLE of what was said. Nobody writes the whole
 * of it. A kitchen writes `12 Lamaha Street, Queenstown`, and the tariff's
 * name for that is Queenstown Georgetown; every pass above wants the
 * tariff's full name somewhere in the address, so the address reached
 * NOTHING and `findZone` answered `unknown`.
 *
 * Unknown is the one answer that loses the fare. A bare "Queenstown" was
 * never unknown - it is a question, because Queenstown Corentyne is a
 * $17,400 taxi fare 58 km the other way - and the street number in front of
 * it was LOSING that question. So the base told the kitchen to put the area
 * on the end, where the area already was, and it went round again forever
 * with the food in the window.
 *
 * REACHED ONLY where the answer would otherwise be unknown, after the
 * squeezed-together pass has also given up. It can turn nothing into an
 * answer or into a question; it can never change an answer that existed.
 *
 * THE WINDOW HAS TO BE THE VILLAGE, and that is the whole difficulty.
 *
 * The first version asked only that the span be part of a tariff name, and
 * the suite caught it inside a minute: "Canal 2" was answered *Canal Number
 * One* and "Belle West" was answered *Belle Vue*. Both are the confident
 * wrong answer this file exists to refuse - `canal` and `belle` are not
 * villages, they are the first words of compound ones, and a different
 * canal is a different place.
 *
 * What separates them from Queenstown is not length and not spelling: it is
 * WHAT THE TARIFF ADDED. Queenstown Georgetown is a village the tariff
 * qualified by the band it stands in, and a kitchen does not write the band.
 * Canal Number One is a village whose name is three words. So a candidate is
 * only kept when every word it adds beyond the span says WHERE - a band, a
 * corridor or a direction, all of it read off the tariff's own columns.
 *
 * And the main loop's guard is kept too: what is LEFT OVER of the address
 * must not itself name somewhere, or "Canvas City" finds `city` inside
 * Rainbow City and books the wrong town.
 */
function namedInside(said: string): ZoneLookup {
  return namedInsideSpan(said).answer;
}

/**
 * The same, with the number of words the name accounted for.
 *
 * The span is what lets the gathering below be overruled honestly: an answer
 * that reads more of the address than the best near spelling did is a better
 * answer, and an answer that reads the same words EXACTLY beats one that had
 * to bend a spelling to get there.
 */
function namedInsideSpan(said: string): { answer: ZoneLookup; span: number } {
  const words = said.split(' ').filter(Boolean);
  const table = zones();

  // The whole string was already asked, twice, above. Longest span first: a
  // span that accounts for more of the address names the place better than
  // one that accounts for less.
  for (let span = words.length - 1; span >= 1; span -= 1) {
    for (let i = 0; i + span <= words.length; i += 1) {
      const window = words.slice(i, i + span);
      if (!window.some(namesSomething)) continue;

      const rest = [...words.slice(0, i), ...words.slice(i + span)];
      if (rest.some(namesSomething)) continue;

      const want = window.join(' ');

      // Everything that answers to the span, before any of it is judged. A
      // KIND of thing left over refuses a name that does not own that word:
      // "Republic Bank" finds `republic` inside Republic Park, and `bank` is
      // filler, so the leftover rule alone lets it through.
      const sayable = table.filter(
        (z) =>
          holds(plain(z.place), want) &&
          !rest.some((w) => KIND_WORD.has(w) && !plain(z.place).split(' ').includes(w)),
      );
      // And of those, the ones the tariff merely qualified by WHERE.
      const kept = sayable.filter((z) => onlyQualifiedByWhere(want, z.place));
      if (kept.length === 0) continue;

      // A NAMESAKE THE TARIFF DID NOT MERELY QUALIFY makes the span a
      // question rather than an answer, and it goes into the question.
      //
      // `Hope` is Hope East Coast — the tariff's Hope, qualified by its band
      // — and it is also Hope Lowlands, Better Hope and Good Hope, which are
      // their own names and not Hope at all. Answering Hope East Coast on
      // the strength of being the only qualified one would send a car to one
      // village out of four with nothing on the screen to say so. A bare
      // "Hope" has always asked; an address with Hope in it now asks the
      // same question rather than a different one.
      const answer = kept.length === sayable.length ? kept : sayable;

      if (!hasToBeAsked(answer)) {
        // The shortest, being the nearest to what they actually said.
        const nearest = [...answer].sort((a, b) => a.place.length - b.place.length)[0]!;
        return {
          answer: { kind: 'found', match: { ...nearest, exact: true, distance: 0 } },
          span,
        };
      }
      return {
        answer: {
          kind: 'ambiguous',
          candidates: answer.map((z) => ({ ...z, exact: false, distance: 0 })),
        },
        span,
      };
    }
  }

  return { answer: { kind: 'unknown' }, span: 0 };
}

/** The fee for an address, or null when the tariff cannot answer. */
export function zoneFeeFor(text: string): { place: string; zone: string; fee: number } | null {
  const found = findZone(text);
  if (found.kind !== 'found') return null;
  const { place, zone, fee } = found.match;
  return { place, zone, fee };
}

/** How the fee is said: "East Bank — $1,800". */
export function describeZone(z: { zone: string; fee: number }): string {
  return `${z.zone} — ${money(z.fee)}`;
}

/* ------------------------------------------------- two-ended journeys */

/**
 * The cheapest fee in the tariff: a delivery that goes nowhere.
 *
 * Read from the file rather than written down, so a base that reprices its
 * own tariff reprices this with it. Every fare below is this plus the road.
 */
function baseFee(): number {
  const fees = zones().map((z) => z.fee);
  return fees.length > 0 ? Math.min(...fees) : config.store.deliveryFee;
}

/**
 * What the river costs, read off the cheapest place on the far side.
 *
 * The west is priced from the bridge, not from the map: Vreed-en-Hoop is five
 * kilometres from Stabroek and twenty-five by road. That crossing is inside
 * every west-side fee, so a journey between two places that are both already
 * over there must not be charged for it twice.
 */
function bridgeCost(): number {
  const west = zones().filter((z) => z.corridor.startsWith('West'));
  if (west.length === 0) return 0;
  return Math.min(...west.map((z) => z.fee)) - baseFee();
}

/** What the two corridors share before they part company. */
function sharedTrunk(a: Zone, b: Zone, base: number): number {
  const outA = a.fee - base;
  const outB = b.fee - base;
  // Georgetown is the hub and is on the way to everywhere, so a journey from
  // it is the difference between the two and not the sum.
  if (a.corridor === b.corridor || a.corridor === 'Georgetown' || b.corridor === 'Georgetown') {
    return Math.min(outA, outB);
  }
  // Both sides of the river share the bridge and the run up to it, parting
  // at Vreed-en-Hoop — one going south, one going west.
  if (a.corridor.startsWith('West') && b.corridor.startsWith('West')) return bridgeCost();
  // Everything else parts company in Georgetown itself: one leg in, one out.
  return 0;
}

export type Fare = {
  fee: number;
  from: { place: string; zone: string };
  to: { place: string; zone: string };
  /** Said plainly, for a read-back: "Parika to Diamond". */
  explanation: string;
};

/**
 * What it costs to carry something from one place to another.
 *
 * The tariff prices ONE journey — out of Georgetown — which is the right
 * answer for a delivery, because the base is always at one end of it. A
 * parcel is a two-ended job the same table can only half-describe: priced by
 * its destination alone, a parcel from Parika to Diamond costs what a
 * Diamond delivery costs, and nobody is paid for the seventy kilometres in
 * between.
 *
 * Strip the base off each end and what is left is the road out of town. Same
 * corridor, the fare is the difference; different corridors, the sum, because
 * you come into town and go back out. The bridge is charged once.
 *
 * It reduces to the tariff exactly whenever one end is Georgetown, which is
 * every delivery the base makes — so this is a generalisation of the existing
 * prices, not a second set of them.
 *
 * Null when either end is not in the tariff: better no figure than one made
 * up from half a journey.
 */
export function fareBetween(fromText: string, toText: string): Fare | null {
  const from = findZone(fromText);
  const to = findZone(toText);
  if (from.kind !== 'found' || to.kind !== 'found') return null;

  const base = baseFee();
  const trunk = sharedTrunk(from.match, to.match, base);
  const fee =
    base +
    Math.max(0, from.match.fee - base - trunk) +
    Math.max(0, to.match.fee - base - trunk);

  return {
    fee,
    from: { place: from.match.place, zone: from.match.zone },
    to: { place: to.match.place, zone: to.match.zone },
    explanation: `${from.match.place} to ${to.match.place}`,
  };
}

/**
 * The part of the country a priced place is in, for a question too long to
 * ask in one screen.
 *
 * READ OFF THE TARIFF'S OWN BAND, never written by hand. The band is already
 * a coarse geography — Georgetown, East Bank, Corentyne near, West Coast
 * Berbice — because it is what the fare is set by, and a hand-written list of
 * regions would be my guess at how Guyanese people group their own country
 * against a column that already does it.
 *
 * The one thing stripped is `near` and `far`, which are about PRICE and not
 * about place: "Corentyne near" and "Corentyne far" are one answer to "which
 * part of the country", and asking somebody to choose between them would be
 * asking them to know the tariff.
 *
 * Nothing for a place the tariff cannot price, which is the same answer
 * `findZone` gives and for the same reason.
 */
export function regionOf(place: string): string {
  const found = findZone(place);
  if (found.kind !== 'found') return '';
  const band = String(found.match.zone ?? '').trim();
  if (band === '') return '';
  return band.replace(/\s+(near|far)$/i, '').trim();
}
