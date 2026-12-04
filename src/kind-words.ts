/**
 * The words that name a KIND of thing rather than a particular thing.
 *
 * ONE COPY, read by the two books that need it and for two different
 * questions:
 *
 *   `namesOnlyItsKind` in landmark-memory.ts asks whether a name is NOTHING
 *   BUT these words, and refuses it as a landmark if so.
 *
 *   `lookupZone` in zones.ts asks whether one of these words sits INSIDE a
 *   near-spelling match, and refuses the match if so.
 *
 * It lived in the first of those and zones.ts cannot import from it -
 * landmark-memory imports `findZone` and the two would turn in a circle - so
 * it lives here instead. The alternative was a second copy, and this file
 * exists because of what the last one cost: `streetKey` expanded `st`, `rd`
 * and `ave` while `isStreetTypeWord` had never heard of them, and 839 of 903
 * streets could not be found when somebody wrote the short form.
 *
 * ---------------------------------------------------------------------------
 *
 * Why these words and not others.
 *
 * The map holds a mandir called "Mindir", a church called "Lutheran", and
 * buildings called "Temple", "Masjid", "Nursery", "Pharmacy" and "Library".
 * Each is a real entry and none of them is a name: there is one in every
 * village, the word does not say which, and the tariff's spelling allowance
 * will happily read "temple" as Tempie and "falls" as Wales.
 *
 * The wider junk is caught by counting - a name in more than three places is
 * a kind of building, which dropped "kingdom hall" in seventeen places and
 * "primary school" in ten. These slipped under that because the map only
 * holds two or three of each. So they are named here, which is hand-picking,
 * but it is hand-picking the right small thing.
 *
 * THE LIST IS DELIBERATELY SHORT, and widening it is not free. `park`, `bus`,
 * `city`, `national`, `primary`, `of` and `guyana` were tried and rejected:
 * they caught 21 names and eleven of them are real particular institutions -
 * Bank of Guyana, University of Guyana, Guyana National Stadium, Central High
 * School, National Library, the East Bank and West Bank bus parks, Ministry
 * of Public Health. That is also why `rose ann fun park` and `rosignal bus
 * park` are still misread by the tariff: the words that would catch them cost
 * more than they are worth.
 */
export const KIND_WORD = new Set([
  'school', 'nursery', 'kindergarten', 'college', 'university', 'library',
  'hospital', 'clinic', 'pharmacy', 'dispensary', 'surgery',
  'police', 'station', 'court', 'courthouse', 'prison',
  'church', 'chapel', 'cathedral', 'mosque', 'masjid', 'mandir', 'mindir',
  'temple', 'ashram', 'lutheran', 'christadelphian',
  'market', 'mall', 'bank', 'stadium', 'airport', 'aerodrome', 'airstrip',
  'stelling', 'wharf', 'terminal', 'falls',
  // Six more, chosen against the list they had to catch rather than by
  // sweeping up every word that names a kind of thing. They catch `post
  // office`, `medical clinic`, `gas station`, `ferry terminal`, `new mosque`
  // and `medical pharmacy`, and cost nothing: every one of the eleven real
  // institutions above keeps a word outside this set.
  'post', 'office', 'medical', 'gas', 'ferry', 'new',
]);

/** True when `word` names a kind of thing rather than a particular one. */
export const namesAKind = (word: string): boolean =>
  KIND_WORD.has(String(word ?? '').trim().toLowerCase());

/**
 * WHOLE NAMES that name only a kind, which no single word above can catch.
 *
 * `Primary School` is a building the map holds with that for a name, and the
 * word-by-word rule cannot refuse it: `school` is above and `primary` is not,
 * and `primary` CANNOT GO ABOVE because `New Market Primary School` is a real
 * school in Benab whose every other word — new, market, school — is already
 * there. Widening the word set by one would delete it.
 *
 * So the exact phrase is named instead, and only the exact phrase: a name is
 * refused when it is NOTHING BUT one of these, so `New Market Primary School`
 * and `No. 48 Primary School` both keep their place. It is the same rule as
 * above asking the same question of a name rather than of a word, which is
 * why it lives in this file and not in a second one.
 *
 * ONE ENTRY, and it earned its way in. Keeping the numbers on Berbice's
 * numbered places — see `landmarkKey` — split the ten names that shared the
 * key `primary school` into nine numbered ones and this, and a key in one
 * place is below the three-place floor that used to discard the lot. Without
 * this line a passenger typing "primary school" would be sent to Cove and
 * John, which is the confident-wrong-answer fault in a new place.
 *
 * FIVE MORE OF THIS SHAPE ARE ALREADY IN THE BOOK and are NOT listed here,
 * because they were there before and removing them is a separate decision
 * with its own evidence: `hindu temple` (Enmore), `hindu college` and
 * `methodist church`, `presbyterian church school`, and `national library` —
 * which is the trap, because the National Library is a real particular
 * institution in Georgetown and belongs in the book.
 */
export const KIND_PHRASE = new Set(['primary school']);
