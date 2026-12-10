/**
 * The things a passenger names instead of an address.
 *
 * The tariff is 428 village and ward names. "Brickdam Police Station" is not
 * one of them, and nor is "St Stanislaus College" or "Bourda Market" — but each
 * is a place somebody stands waiting for a car, and each is said far more
 * readily than a lot number. A fare lost for want of a name the map already
 * holds is the same loss the street book was built to stop.
 *
 * This is the second book beside `street-memory.ts`, and it is deliberately
 * NOT in the database. The street index lives there because it learns:
 * every finished delivery is a street and a village that were right, and a
 * count outranks a line from a map. Nothing writes to this one. It is a
 * closed list of names the map holds, read from `data/landmarks.csv` at
 * boot the way the tariff itself is read from `data/delivery-zones.csv`.
 *
 * That also puts it where it is needed. `priceableEnd` in `taxi.ts` is the
 * one place that decides which words a fare is computed from — "the words
 * are untouched: this decides the FARE" — and `taxi.ts` is imported by the
 * repo, so a book in the database could never be consulted from there.
 *
 * `npm run streets` writes the CSV.
 */
import { readFileSync } from 'node:fs';
import { KIND_PHRASE, KIND_WORD } from './kind-words.ts';
import { findZone, plain, soundalike } from './zones.ts';

type Entry = {
  landmark: string;
  place: string;
  kind: string;
  km: number;
  /** Where the building is. Absent for a row written before the book kept it. */
  at: { latitude: number; longitude: number } | null;
  /**
   * The street it stands on, in the street book's spelling, or ''.
   *
   * EMPTY IS THE COMMON CASE and has to stay cheap to read: the map's
   * `addr:street` tag covers about a sixth of the book, so anything that
   * shows this has to read well without it rather than treat a blank as a
   * fault. Never inferred — see the note on the gate in `streets.ts`.
   */
  street: string;
};

let book: Entry[] = [];
let byName = new Map<string, Entry[]>();
let bySound = new Map<string, Entry[]>();
/** Every name in the book, filed under each run of words it begins with. */
let byHead = new Map<string, Entry[]>();
let read = false;

/**
 * Landmarks the last load threw away because their village is not priced.
 *
 * Kept rather than counted away, because the one thing that puts a row here
 * is a tariff place being RENAMED — and that is a change somebody made on
 * purpose, somewhere else, without knowing this book referred to the old
 * name.
 */
let orphaned: string[] = [];

/**
 * How many times the book has been replaced.
 *
 * For anything that builds an index off the book and has to know when that
 * index went stale. `landmarkNames()` spreads the whole map into a new array
 * on every call, so it is the wrong thing to ask on a hot path, and the
 * COUNT is not enough either: a test that swaps one book for another of the
 * same size would be served a stale index with no way to tell.
 */
let generation = 0;
export function landmarkGeneration(): number {
  ensureBook();
  return generation;
}

/** What the last load refused for having no priced village, and why. */
export function orphanedLandmarks(): string[] {
  return [...orphaned];
}

/**
 * Read on first use, not at boot.
 *
 * The same way `zones()` loads the tariff, and for the same reason: this
 * cannot be loaded before the tariff is, because every row is checked
 * against it, and a boot order that has to be got right in two files is a
 * boot order that will one day be got wrong in one of them.
 */
function ensureBook(): void {
  if (read) return;
  read = true;
  loadLandmarksFromDisk();
}

/**
 * A landmark name, stripped to the part that repeats.
 *
 * Two people writing down the same building do not write it the same way.
 * "St. Joseph Mercy Hospital", "st joseph mercy hospital" and "Saint Joseph
 * Mercy Hospital" are one place; so are "GT&T" and "GT and T", and so are
 * "Health Centre" and "Health Center".
 *
 * Returns '' when nothing usable is left, and nothing is kept for those.
 */
export function landmarkKey(written: string): string {
  // Measured BEFORE anything is expanded.
  //
  // The ampersand becomes a word below, and that turned "GT&T" into "gt and
  // t" - six letters, past a four-letter floor, when the thing somebody
  // typed was three. A rule that a normalisation can talk its way out of is
  // not a rule.
  if (String(written ?? '').replace(/[^a-z0-9]/gi, '').length < 4) return '';

  let said = String(written ?? '')
    .toLowerCase()
    // `#8 Primary School` is `No. 8 Primary School` written the short way,
    // and the map uses both. Spelled out here so the rule below has one
    // thing to recognise rather than two: see the note on `no` there.
    //
    // ONLY AT THE FRONT. `Canal #1`, `GLASS Warehouse # 1` and `Region #10
    // Office` carry a hash in the middle, where the number is not a prefix
    // and nothing is being stripped from it anyway — rewriting those would
    // change five keys to no purpose. Three names lead with one.
    .replace(/^\s*#\s*(?=\d)/, 'no ')
    // An abbreviation in brackets is not part of the name.
    //
    // The map holds "Guyana Revenue Authority (GRA)" in Georgetown and
    // "Guyana Revenue Authority" in Canje. Letting the brackets become
    // words filed the first as "guyana revenue authority gra", so the plain
    // name had exactly ONE entry in the book - the Berbice one - and a
    // passenger in Georgetown naming the GRA was quoted eleven thousand
    // dollars to Canje with nothing to say it was wrong.
    //
    // Dropped, both are the same name, the book holds two places for it,
    // and the shop asks which. A question costs a message.
    .replace(/\([^)]*\)/g, ' ')
    // The ampersand is a word, and half the signs in Guyana use it.
    .replace(/&/g, ' and ')
    // Apostrophes are decoration: queen's and queens are one college.
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!said) return '';

  // A leading house or lot number, which belongs to an address and not to
  // the name of the building.
  //
  // `no` IS NOT ONE OF THEM, and used to be. In Berbice a number IS the name:
  // the tariff prices fifteen villages called No. 15 Susannah, No. 41 Java,
  // No. 69 Friendship, and the map spells eight more as `No. 16 or
  // Belladrum`. Stripping the number left the key `or belladrum` — a
  // connective and a village — so the book held a name nobody would type and
  // `no 16` reached NOTHING.
  //
  // WHAT THAT COST, and it is worse than the odd key. Every one of the eight
  // is a village whose bare name the tariff deliberately asks about: Kingston
  // is in Georgetown and on the Corentyne, and so it goes for Union, Good
  // Hope, Prospect, Hermitage, Rising Sun and Mary's Hope. The NUMBER is the
  // one thing that says which, and it was the one thing thrown away. A
  // passenger saying the most precise thing they could say was answered with
  // a question.
  //
  // `lot` and `plot` stay, and so does a bare leading number: "Lot 20 Garnet
  // Street" and "45 Sheriff Street" are addresses, where the number is the
  // house and not the place.
  //
  // MEASURED, and the scope matters because the first figure I wrote was the
  // small half of it. 9 of the 306 hand-added names keep a digit they were
  // losing — and 109 of the 6,169 names in the map cache do, because Berbice
  // numbers nearly every village on both coasts: No. 17 Bohemia, No. 41 Java,
  // No. 9 or Little Bleyendaal, No. 33 or Wellington Park. In the book that
  // comes out as 18 rows replaced by 38, 1,255 pairs to 1,275, and
  // `streets.csv` byte-for-byte identical: the rule reads names, and a street
  // name does not lead with a number.
  said = said.replace(/^(?:lot|plot)?\s*\d+\s*[a-z]?\s+(?=[a-z])/, '');

  const original = said.split(' ');
  said = original
    .map((w, i) => {
      // A saint, written the short way. Only as the FIRST word and only
      // with something after it, because that is how saints are written —
      // "St Joseph Mercy", "St Stanislaus". A trailing "st" is a street,
      // which is the other book's business, and this must not rename it.
      if (w === 'st') return i === 0 && original.length > 1 ? 'saint' : 'st';
      if (w === 'center') return 'centre';
      if (w === 'govt' || w === 'gov') return 'government';
      if (w === 'sch') return 'school';
      if (w === 'hosp') return 'hospital';
      return w;
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Too short to be a name anybody would type, and too short for any
  // spelling allowance to be safe about: 'GTT' and 'Gt&t' are both on the
  // map and neither is a place.
  if (said.replace(/[^a-z0-9]/g, '').length < 4) return '';

  return said;
}

/**
 * A name that is only the kind of thing it is.
 *
 * The words themselves are in `kind-words.ts`, with the reasoning for each
 * of them, because `lookupZone` needs the same list for a different question
 * and a rule about what names a kind of thing is not a rule to have two of.
 *
 * Only as a WHOLE name here. "Bourda Market" and "Albion Police" are exactly
 * what somebody says, and the word that makes them useful is the other one.
 */
export const namesOnlyItsKind = (key: string): boolean =>
  KIND_PHRASE.has(key) || key.split(' ').every((w) => KIND_WORD.has(w));

/**
 * A landmark may not take a village's name.
 *
 * This is the fault that priced Main Street as Tain, turned around. The
 * tariff's matcher folds consonants and allows a letter of difference per
 * seven, so a book of two thousand landmark names consulted before the
 * villages would begin answering for them — a shop called Hope, a school
 * called Kitty — and every fare from that village would go wrong.
 *
 * The village keeps its name. A landmark whose whole name IS a place the
 * tariff carries is refused at import and again here at load, because the
 * CSV is a file a person can edit and this is the one mistake that must not
 * be possible to make by hand.
 */
export function takesAVillagesName(name: string): boolean {
  const key = landmarkKey(name);
  if (!key) return false;
  const found = findZone(key);
  return found.kind === 'found' && plain(found.match.place) === plain(key);
}

/** Reads the book from the text of the CSV. Replaces whatever was loaded. */
export function loadLandmarks(text: string): number {
  const rows: Entry[] = [];
  orphaned = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const row = line.trim();
    if (row === '' || row.startsWith('#') || row.startsWith('landmark,')) continue;
    const [name, kind, place, km, lat, lon, street] = row.split(',');
    const key = landmarkKey((name ?? '').trim());
    const where = (place ?? '').trim();
    if (!key || !where) continue;
    // The village keeps its name, however the CSV was edited.
    if (takesAVillagesName(key)) continue;
    // And a name that is only the kind of thing it is names nothing.
    if (namesOnlyItsKind(key)) continue;
    // And a place the tariff cannot price is no use as an answer.
    //
    // COUNTED, because this is how renaming a tariff place silently shrinks
    // the book. The `place` column holds a tariff name, so qualifying
    // `Queenstown` as `Queenstown Georgetown` orphaned every landmark filed
    // under the old one — twelve of them — and the only sign was the count
    // dropping from 957 to 945 in a log line nobody was reading. A number
    // with a reason beside it is the difference between noticing that and
    // not.
    //
    // The cure is to run `npm run streets` after a rename, which re-files
    // them: the importer resolves each landmark to a tariff place itself.
    if (findZone(where).kind !== 'found') {
      orphaned.push(`${key} (filed under ${where})`);
      continue;
    }
    const latitude = Number(lat);
    const longitude = Number(lon);
    rows.push({
      landmark: key,
      place: where,
      kind: (kind ?? '').trim(),
      km: Number(km) || 0,
      at:
        Number.isFinite(latitude) && Number.isFinite(longitude) && latitude !== 0
          ? { latitude, longitude }
          : null,
      // A CSV written before the book held streets has six columns, and
      // reads here as '' rather than as undefined leaking into a message.
      street: (street ?? '').trim(),
    });
  }

  read = true;
  generation += 1;
  book = rows;
  byName = new Map();
  bySound = new Map();
  byHead = new Map();
  for (const r of rows) {
    const named = byName.get(r.landmark) ?? [];
    named.push(r);
    byName.set(r.landmark, named);

    // Filed under every run of words the name BEGINS with, so that the
    // words a passenger actually says can find the full names that extend
    // them. "republic bank robb street" goes in under "republic" and under
    // "republic bank"; the guards in `placesOfTheFamily` throw the first of
    // those away and keep the second.
    const words = r.landmark.split(' ');
    for (let n = 1; n < words.length; n++) {
      const head = words.slice(0, n).join(' ');
      const under = byHead.get(head) ?? [];
      under.push(r);
      byHead.set(head, under);
    }

    const sound = soundalike(r.landmark);
    if (!sound) continue;
    const alike = bySound.get(sound) ?? [];
    alike.push(r);
    bySound.set(sound, alike);
  }
  return rows.length;
}

/** Reads the book from disk. A machine without the CSV simply has no book. */
export function loadLandmarksFromDisk(file = './data/landmarks.csv'): number {
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return 0;
  }
  const n = loadLandmarks(text);
  if (n > 0) console.log(`[landmarks] ${n} landmark-and-place pair(s) read from the map`);
  if (orphaned.length > 0) {
    console.log(
      `[landmarks] ${orphaned.length} refused — their village is not in the tariff. ` +
        `A place was probably renamed; run npm run streets to re-file them. ` +
        orphaned.slice(0, 4).join(', ') +
        (orphaned.length > 4 ? ', ...' : ''),
    );
  }
  return n;
}

/**
 * A key as a NAME, for showing somebody.
 *
 * The book stores keys, because a key is what a typed name is matched
 * against: lowercase, punctuation gone, "saint" spelled out. That is right
 * for matching and wrong for reading. Offered back raw, a suggestion row
 * read "brickdam police station", which looks like something broken rather
 * than like the place somebody meant.
 *
 * The small words stay small, because "Bank of Guyana" is not "Bank Of
 * Guyana" and a shop that writes it that way looks like it is guessing.
 */
const SMALL = new Set(['of', 'and', 'the', 'at', 'on', 'in', 'de', 'la']);

export function landmarkAsAName(key: string): string {
  return String(key ?? '')
    .split(' ')
    .map((word, i) =>
      i > 0 && SMALL.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
}

/**
 * The book's own spelling of a landmark it holds, for anything that has to
 * WRITE the name down rather than match it.
 *
 * EXACT ONLY, for the reason `pinForLandmark` is exact only: `areasForLandmark`
 * reaches by sound, which is right for settling which village a typed name is
 * in and too loose for filling in a field somebody will read as a fact. A
 * parcel's sender is who the associate asks for at the gate, and a shop that
 * answered a soundalike there would have put a stranger's name on the card.
 *
 * '' for anything the book does not hold, which is the ordinary answer and
 * not a failure: a village is not a landmark, and 440 of the 1,669 places a
 * code can be printed for are villages.
 *
 * Measured over those 1,669: the book holds 1,229 of them exactly, every one
 * of the other 440 is a tariff village, and not one is reached only by sound.
 * The two kinds do not overlap, because a landmark may not take a village's
 * name — see `takesAVillagesName`, which refuses that at import.
 */
export function nameForLandmark(written: string): string {
  ensureBook();
  const key = landmarkKey(written);
  if (!key) return '';
  const rows = byName.get(key);
  if (!rows || rows.length === 0) return '';
  // Whatever the village, and however many. `pinForLandmark` needs one row
  // because a pin is a point and two villages is two points; a NAME is the
  // same name in both of them. Bourda Market stands in Alberttown and in
  // Stabroek and is called Bourda Market in each.
  return landmarkAsAName(rows[0]!.landmark);
}

/** Every name in the book, for anything that has to search it by spelling. */
export function landmarkNames(): string[] {
  ensureBook();
  return [...byName.keys()];
}

export function landmarkCount(): number {
  ensureBook();
  return book.length;
}

/** Everything the base would need to say about a known landmark. */
export type LandmarkGuess = { place: string; seen: number };

/**
 * Where this landmark stands.
 *
 * Same shape as `areasForStreet` on purpose: both answer "these words are
 * not a village, so which village are they in?", and both hand their answer
 * to the same tap question. A caller does not need to know which book
 * replied. `seen` is always zero — nothing writes to this book — and it is
 * here so the two answers are interchangeable.
 *
 * Empty for anything not in the book, which is the ordinary answer.
 */
export function areasForLandmark(written: string): LandmarkGuess[] {
  ensureBook();
  const key = landmarkKey(written);
  if (!key) return [];

  const exact = byName.get(key);
  if (exact && exact.length > 0) {
    return [...exact]
      .sort((a, b) => a.km - b.km)
      .map((r) => ({ place: r.place, seen: 0 }));
  }

  // A spelling allowance, and a narrow one.
  //
  // Narrower than the street book's, which reaches for the nearest key by
  // sound and then by distance. A landmark name is long and particular —
  // "saint joseph mercy hospital" — so an exact read answers nearly every
  // real one, and a reach is what would let "kitty market" start answering
  // for Kitty.
  //
  // Only when everything that sounds alike is the SAME landmark. Two
  // different buildings that sound the same is a question, and this is not
  // the place that can ask it.
  const sound = soundalike(key);
  if (!sound) return [];
  const alike = bySound.get(sound);
  if (!alike || alike.length === 0) return [];
  if (new Set(alike.map((r) => r.landmark)).size > 1) return [];
  return [...alike].sort((a, b) => a.km - b.km).map((r) => ({ place: r.place, seen: 0 }));
}

/**
 * Words that join a name together and never end one.
 *
 * "ministry of" is a run of words 26 names begin with and is not anything a
 * passenger says. The test is on the LAST word only: "Bank of Guyana" ends
 * in a word that is on this list nowhere.
 */
const HALF_A_NAME = new Set([
  'of', 'and', 'the', 'en', 'la', 'de', 'des', 'du', 'a', 'to', 'for', 'in', 'on', 'at',
]);

/**
 * The villages holding every landmark whose name STARTS with these words.
 *
 * The third thing to try, after the exact name and the street book, and the
 * one that answers what a passenger says rather than what a sign says.
 * Nobody types "Republic Bank Robb Street". They type "Republic Bank", and
 * the book held fifteen names beginning with those two words and not one
 * name that WAS them, so the whole family was unreachable — the base said
 * it did not know Republic Bank while holding thirteen villages it stands
 * in. A question is the honest answer to a name that belongs to more than
 * one building, and the shop already has the screen that asks it.
 *
 * FOUR GUARDS, and each of them is a measurement. Of the 264 runs of words
 * two or more names share, these keep 48:
 *
 *   two words at least  — 180 refused. One word is where the junk is:
 *     "guyana" begins 40 names, "saint" 39, "national" 11, "police" 6. None
 *     of them names a thing, and asking "which Guyana?" is not a question.
 *
 *   a whole phrase      — 17 refused for ending in a joining word, so
 *     "ministry of" and "our lady of" and "vreed en" are not offered as
 *     though somebody had finished saying them.
 *
 *   not a kind of thing — `namesOnlyItsKind`, the same rule the loader
 *     uses. Nothing is caught by it today and it belongs here anyway: the
 *     day somebody adds "Post Office Bartica" and "Post Office Charity",
 *     "post office" must not become a family.
 *
 *   not a village       — 41 refused because the TARIFF knows them.
 *     "Diamond" begins nine names and is a village with a fare; so are
 *     Rosignol, Parika, Enmore, New Amsterdam. The caller in
 *     `conversation.ts` asks the tariff before it gets here, so those never
 *     reach this function from there — the test is here so the function is
 *     not a trap for the next caller, which will not know the order.
 *
 *     NOT `found`, which is the version I wrote first and the test caught.
 *     The tariff has three answers and the third is `ambiguous`: it prices
 *     Golden Grove East Coast and Golden Grove East Bank, so a bare "Golden
 *     Grove" is a question it already knows how to ask, with the two right
 *     villages in it. This rule fired on it anyway and offered Golden Grove
 *     East Coast, Great Diamond, Haslington and Nabaclis — three of them
 *     villages that merely hold a school with Golden Grove in its name.
 *     Anything the tariff has an opinion about belongs to the tariff.
 *
 * It cannot make an existing answer worse. Every one of the 48 answers
 * NOTHING in either book today: a run of words that reaches a name is
 * served by the exact read above and never arrives here. The whole of what
 * this changes is a refusal becoming a question.
 *
 * Villages, not building names, because the village is what the tariff
 * prices and what the tap and the typed reply already resolve. Sorted by
 * name, which is as honest as the order can be — nothing here says one
 * branch is likelier than another, and the screen that asks names all of
 * them rather than leaving the sort to decide.
 */
export function placesOfTheFamily(written: string): LandmarkGuess[] {
  ensureBook();
  const head = landmarkKey(written);
  if (!head) return [];

  const words = head.split(' ');
  if (words.length < 2) return [];
  if (HALF_A_NAME.has(words[words.length - 1]!)) return [];
  if (namesOnlyItsKind(head)) return [];
  if (byName.has(head)) return [];
  if (findZone(head).kind !== 'unknown') return [];

  const family = byHead.get(head);
  if (!family) return [];
  // Two NAMES, not two rows. Three Republic Banks in Cummingsburg is one
  // branch's worth of question, and a name in two villages is already a
  // question the exact read above knows how to ask.
  if (new Set(family.map((r) => r.landmark)).size < 2) return [];

  const places = [...new Set(family.map((r) => r.place))].sort((a, b) => a.localeCompare(b));
  return places.map((place) => ({ place, seen: 0 }));
}

/**
 * The one village this landmark stands in, or nothing.
 *
 * For the places that must choose a figure rather than ask a question. A
 * landmark in two villages — there is more than one Bush Lot school — is a
 * question for the passenger, and answering it here would be a guess with a
 * car on the end of it.
 */
export function placeOfLandmark(written: string): string | null {
  const areas = areasForLandmark(written);
  if (areas.length !== 1) return null;
  return areas[0]!.place;
}

/**
 * Where the building is, for a landmark that names exactly one.
 *
 * The village prices the trip; this is for the card. A chauffeur is not
 * driving to Werk-en-Rust, he is driving to the Brickdam Police Station, and
 * the shop has known where that is since the book was imported — it simply
 * wrote out the village and threw the coordinate away.
 *
 * It is the SHOP'S evidence and never the passenger's pin, and whatever shows
 * it has to say which. The card already makes that distinction for a pin that
 * disagrees with the place it was sent for, and the reason is written there:
 * "a link offered as the new address that is thirty kilometres from it is
 * worse than no link, because it is confident and tappable and somebody will
 * drive to it."
 *
 * Nothing for a landmark in more than one village, because the one it would
 * pin is a guess with a car on the end of it; nothing for a name the book
 * reached for by sound rather than matched, because a pin is too specific a
 * claim to rest on a spelling allowance; and nothing for a row imported
 * before the book kept coordinates.
 *
 * Reads the whole string and then the part before the first comma, because an
 * end is stored with its area joined on — "Brickdam Police Station,
 * Werk-en-Rust" — and that is the form the card is built from.
 */
export function pinForLandmark(
  written: string,
): {
  latitude: number;
  longitude: number;
  name: string;
  place: string;
  street: string;
} | null {
  ensureBook();
  const tries = [String(written ?? '').trim()];
  const comma = tries[0]!.indexOf(',');
  if (comma > 0) tries.push(tries[0]!.slice(0, comma).trim());

  for (const attempt of tries) {
    const key = landmarkKey(attempt);
    if (!key) continue;
    // Exact only. `areasForLandmark` will reach by sound, which is right for
    // settling a village and too loose for dropping a pin on a building.
    const rows = byName.get(key);
    if (!rows || rows.length !== 1) continue;
    const row = rows[0]!;
    if (!row.at) continue;
    return {
      latitude: row.at.latitude,
      longitude: row.at.longitude,
      name: landmarkAsAName(row.landmark),
      place: row.place,
      // The street as a name, not as a key, because this goes on a card a
      // driver reads. '' where the map never said.
      street: row.street ? landmarkAsAName(row.street) : '',
    };
  }
  return null;
}

/** Whether these words name a landmark the shop knows at all. */
export function isAKnownLandmark(written: string): boolean {
  return areasForLandmark(written).length > 0;
}
