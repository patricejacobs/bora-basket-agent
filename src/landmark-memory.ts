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
import { findZone, plain, soundalike } from './zones.ts';

type Entry = {
  landmark: string;
  place: string;
  kind: string;
  km: number;
  /** Where the building is. Absent for a row written before the book kept it. */
  at: { latitude: number; longitude: number } | null;
};

let book: Entry[] = [];
let byName = new Map<string, Entry[]>();
let bySound = new Map<string, Entry[]>();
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
  said = said.replace(/^(?:lot|plot|no)?\s*\d+\s*[a-z]?\s+(?=[a-z])/, '');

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
 * The map holds a mandir called "Mindir", a church called "Lutheran", and
 * buildings called "Temple", "Masjid", "Nursery", "Pharmacy" and "Library".
 * Each is a real entry and none of them is a name: there is one in every
 * village, the word does not say which, and the tariff's spelling allowance
 * will happily read "temple" as Tempie and "falls" as Wales.
 *
 * The wider junk is caught by counting - a name in more than three places
 * is a kind of building, which dropped "kingdom hall" in seventeen places
 * and "primary school" in ten. These slipped under that because the map
 * only holds two or three of each. So they are named here, which is
 * hand-picking, but it is hand-picking the right small thing.
 *
 * Only as a WHOLE name. "Bourda Market" and "Albion Police" are exactly
 * what somebody says, and the word that makes them useful is the other one.
 */
const BARE_TYPE_WORD = new Set([
  'school', 'nursery', 'kindergarten', 'college', 'university', 'library',
  'hospital', 'clinic', 'pharmacy', 'dispensary', 'surgery',
  'police', 'station', 'court', 'courthouse', 'prison',
  'church', 'chapel', 'cathedral', 'mosque', 'masjid', 'mandir', 'mindir',
  'temple', 'ashram', 'lutheran', 'christadelphian',
  'market', 'mall', 'bank', 'stadium', 'airport', 'aerodrome', 'airstrip',
  'stelling', 'wharf', 'terminal', 'falls',
  // Six more, chosen against the list they had to catch rather than by
  // sweeping up every word that names a kind of thing.
  //
  // That sweep was the obvious move and it was wrong. A wider vocabulary -
  // adding `national`, `city`, `primary`, `bus`, `park`, `of`, `guyana` -
  // caught 21 names, and eleven of them are real particular institutions:
  // Bank of Guyana, University of Guyana, Guyana National Stadium, Central
  // High School, National Library, the East Bank and West Bank bus parks,
  // Ministry of Public Health. Killing those to reach `post office` would
  // have been the same trade as reading this book before the tariff - a
  // hundred and eighty-one right answers spent on nine.
  //
  // These six catch `post office`, `medical clinic`, `gas station`, `ferry
  // terminal`, `new mosque` and `medical pharmacy`, and cost nothing: every
  // one of the eleven keeps a word outside this set.
  'post', 'office', 'medical', 'gas', 'ferry', 'new',
]);

export const namesOnlyItsKind = (key: string): boolean =>
  key.split(' ').every((w) => BARE_TYPE_WORD.has(w));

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
    const [name, kind, place, km, lat, lon] = row.split(',');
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
    });
  }

  read = true;
  book = rows;
  byName = new Map();
  bySound = new Map();
  for (const r of rows) {
    const named = byName.get(r.landmark) ?? [];
    named.push(r);
    byName.set(r.landmark, named);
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
): { latitude: number; longitude: number; name: string; place: string } | null {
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
    };
  }
  return null;
}

/** Whether these words name a landmark the shop knows at all. */
export function isAKnownLandmark(written: string): boolean {
  return areasForLandmark(written).length > 0;
}
